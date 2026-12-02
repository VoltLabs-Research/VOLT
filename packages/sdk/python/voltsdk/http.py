from __future__ import annotations

import logging
import os
import zipfile
from email.message import Message
from email.utils import collapse_rfc2231_value
from dataclasses import dataclass, field
from typing import Any

import requests
from requests.adapters import HTTPAdapter
from urllib3.exceptions import MaxRetryError, ReadTimeoutError
from urllib3.util.retry import Retry

from .exceptions import (
    VoltAPIError,
    VoltAuthenticationError,
    VoltConnectionError,
    VoltError,
    VoltNotFoundError,
    VoltPermissionError,
    VoltTimeoutError,
    VoltValidationError,
)

logger = logging.getLogger('voltsdk')

_DEFAULT_MESSAGES = {
    400: 'Request rejected',
    401: 'Invalid or expired secret key',
    403: 'Insufficient permissions',
    404: 'Resource not found',
}

_ERRORS_BY_STATUS: dict[int, type[VoltAPIError]] = {
    400: VoltValidationError,
    401: VoltAuthenticationError,
    403: VoltPermissionError,
    404: VoltNotFoundError,
}


@dataclass
class Page:
    """One page of a paginated answer: ``{ data: [...], meta: { total, limit, offset, ... } }``.

    ``extra`` holds whatever else the server put in ``meta`` (a listing's columns, for instance).
    """

    items: list
    total: int
    limit: int
    offset: int
    extra: dict = field(default_factory=dict)

    @property
    def has_more(self) -> bool:
        return self.offset + len(self.items) < self.total


def _split_code(code: str) -> tuple[str, str | None]:
    """``Domain::Cause:detail`` is the code ``Domain::Cause`` and the detail ``detail``."""
    domain, separator, rest = code.partition('::')
    if not separator:
        return code, None
    cause, colon, detail = rest.partition(':')
    return f'{domain}::{cause}', (detail if colon else None)


def _attachment_name(content_disposition: str) -> str | None:
    """The file name a ``Content-Disposition`` gives, ``filename*`` (RFC 5987) before ``filename``,
    reduced to its last path segment so a server can never write outside ``dest``."""
    if not content_disposition:
        return None
    header = Message()
    header['Content-Disposition'] = content_disposition
    names = [value for key, value in header.get_params(header='content-disposition') if key == 'filename']
    # `filename*` arrives as a (charset, language, value) triple; RFC 6266 says it wins over `filename`.
    extended = [value for value in names if isinstance(value, tuple)]
    chosen = extended[0] if extended else (names[0] if names else None)
    if chosen is None:
        return None
    name = collapse_rfc2231_value(chosen)
    if not name:
        return None
    name = os.path.basename(name.replace('\\', '/'))
    return name if name not in ('', '.', '..') else None


def _raise_for_status(response: requests.Response, url: str, path: str) -> None:
    if response.status_code < 400:
        return

    body: Any = None
    try:
        body = response.json()
    except ValueError:
        body = None

    raw_code = body.get('error') if isinstance(body, dict) else None
    code, detail = _split_code(raw_code) if isinstance(raw_code, str) else (None, None)
    fields = body.get('errors') if isinstance(body, dict) and isinstance(body.get('errors'), dict) else None

    default = _DEFAULT_MESSAGES.get(response.status_code, 'Request failed')
    if response.status_code == 404 and code is None:
        default = f'Resource not found: {path}'
    message = raw_code or default

    error_cls = _ERRORS_BY_STATUS.get(response.status_code, VoltAPIError)
    raise error_cls(response.status_code, message, url, code=code, detail=detail, fields=fields)

def _transport_error(exc: requests.RequestException, url: str) -> VoltError:
    """The SDK error for a request that never got a whole answer."""
    reason = exc.args[0].reason if exc.args and isinstance(exc.args[0], MaxRetryError) else None
    # Once the retries run out, requests reports a read timeout as a ConnectionError.
    if isinstance(exc, requests.Timeout) or isinstance(reason, ReadTimeoutError):
        return VoltTimeoutError(f'Request timed out: {url}')
    if isinstance(exc, requests.ConnectionError):
        return VoltConnectionError(f'Cannot connect to {url}')
    # A body cut short mid-download.
    if isinstance(exc, requests.exceptions.ChunkedEncodingError):
        return VoltConnectionError(f'The connection to {url} broke before the answer was complete')
    return VoltError(f'Request failed: {url} ({exc})')

class HttpTransport:

    def __init__(
        self,
        base_url: str,
        secret_key: str,
        timeout: int = 30,
    ) -> None:
        self.base_url = base_url.rstrip('/')
        self.timeout = timeout
        self._team: dict | None = None

        self.session = requests.Session()
        self.session.headers.update({
            'Authorization': f'Bearer {secret_key}',
            'Accept': 'application/json',
        })

        retry = Retry(
            total=3,
            backoff_factor=0.5,
            status_forcelist=[502, 503, 504],
            allowed_methods=['GET'],
            # After the last retry, hand back the 5xx answer so it raises VoltAPIError like any
            # other refusal, instead of urllib3's RetryError.
            raise_on_status=False,
        )
        adapter = HTTPAdapter(max_retries=retry)
        self.session.mount('http://', adapter)
        self.session.mount('https://', adapter)

    @property
    def team(self) -> dict:
        """The team the secret key belongs to, asked for once."""
        if self._team is None:
            self._team = self.get('/teams/secret-keys/me')
        return self._team

    @property
    def team_id(self) -> str:
        return self.team.get('team')

    def get(self, path: str, params: dict[str, Any] | None = None) -> dict:
        return self._request('GET', path, params=params)

    def get_bytes(
        self,
        path: str,
        params: dict[str, Any] | None = None,
    ) -> bytes:
        return self._open('GET', path, params=params).content

    def get_page(
        self,
        path: str,
        params: dict[str, Any] | None = None,
        *,
        limit: int,
        offset: int = 0,
    ) -> Page:
        payload = self._send('GET', path, params={**(params or {}), 'limit': limit, 'offset': offset})
        items = payload.get('data') if isinstance(payload, dict) else None
        if not isinstance(items, list):
            items = []
        meta = payload.get('meta') if isinstance(payload, dict) else None
        if not isinstance(meta, dict):
            # Not a paginated answer: everything there is came in this one.
            return Page(items=items, total=offset + len(items), limit=limit, offset=offset)

        extra = {key: value for key, value in meta.items() if key not in ('total', 'limit', 'offset')}
        return Page(
            items=items,
            total=int(meta.get('total', offset + len(items))),
            limit=int(meta.get('limit', limit)),
            offset=int(meta.get('offset', offset)),
            extra=extra,
        )

    def post(
        self,
        path: str,
        json: dict | None = None,
        params: dict[str, Any] | None = None,
    ) -> dict:
        return self._request('POST', path, json=json, params=params)

    def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        payload = self._send(method, path, **kwargs)
        if isinstance(payload, dict):
            return payload.get('data')
        return None

    def _send(self, method: str, path: str, **kwargs: Any) -> Any:
        """Sends the request and answers the decoded body: ``{ data }``, ``{ data, meta }``, or
        ``None`` for an answer without one (``204``)."""
        response = self._open(method, path, **kwargs)
        if response.status_code == 204 or not response.content:
            return None
        try:
            return response.json()
        except ValueError as exc:
            raise VoltAPIError(
                response.status_code, 'The server answered something that is not JSON', self._url(path),
            ) from exc

    def _open(self, method: str, path: str, **kwargs: Any) -> requests.Response:
        """Sends the request and answers the response, raising for any answer the server refused."""
        url = self._url(path)
        kwargs.setdefault('timeout', self.timeout)
        try:
            response = self.session.request(method, url, **kwargs)
        except requests.RequestException as exc:
            raise _transport_error(exc, url) from exc
        _raise_for_status(response, url, path)
        return response

    def _url(self, path: str) -> str:
        return f"{self.base_url}/{path.lstrip('/')}"

    def download_stream(
        self,
        path: str,
        fallback_name: str,
        dest: str = '.',
        params: dict[str, Any] | None = None,
        *,
        filename: str | None = None,
    ) -> str:
        """Streams ``path`` into ``dest``, as ``filename`` when given and otherwise under the name the
        server gives it (``fallback_name`` when it gives none). Answers the path written."""
        url = self._url(path)
        os.makedirs(dest, exist_ok=True)
        file_path: str | None = None

        try:
            with self.session.get(
                url, stream=True, timeout=self.timeout, params=params,
            ) as response:
                _raise_for_status(response, url, path)

                filename = (
                    filename
                    or _attachment_name(response.headers.get('Content-Disposition', ''))
                    or fallback_name
                )
                file_path = os.path.join(dest, filename)
                downloaded = 0

                with open(file_path, 'wb') as fh:
                    for chunk in response.iter_content(chunk_size=8192):
                        if chunk:
                            fh.write(chunk)
                            downloaded += len(chunk)

                logger.info('Downloaded %s (%d bytes)', filename, downloaded)
        except requests.RequestException as exc:
            # A truncated file would pass for the whole download.
            if file_path is not None and os.path.exists(file_path):
                os.remove(file_path)
            raise _transport_error(exc, url) from exc

        return file_path

    @staticmethod
    def unzip_recursive(zip_path: str, *, max_depth: int = 16) -> str:
        if not zip_path.lower().endswith('.zip'):
            return zip_path

        extract_dir = zip_path[:-4]
        os.makedirs(extract_dir, exist_ok=True)

        with zipfile.ZipFile(zip_path, 'r') as zf:
            zf.extractall(extract_dir)

        for _ in range(max_depth):
            nested: list[str] = []
            for root, _dirs, files in os.walk(extract_dir):
                for fname in files:
                    if fname.lower().endswith('.zip'):
                        nested.append(os.path.join(root, fname))
            if not nested:
                break
            for nz in nested:
                sub_dir = nz[:-4]
                os.makedirs(sub_dir, exist_ok=True)
                with zipfile.ZipFile(nz, 'r') as zf:
                    zf.extractall(sub_dir)
                os.remove(nz)
        else:
            raise VoltError(
                f'Nested zip extraction exceeded {max_depth} levels for {zip_path!r}.'
            )

        return extract_dir
