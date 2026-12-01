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

class HttpTransport:

    def __init__(
        self,
        base_url: str,
        secret_key: str,
        timeout: int = 30,
    ) -> None:
        self.base_url = base_url.rstrip('/')
        self.timeout = timeout
        self._team_id: str | None = None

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
    def team_id(self) -> str:
        if self._team_id is None:
            data = self.get('/teams/secret-keys/me')
            self._team_id = data.get('team')
        return self._team_id

    def get(self, path: str, params: dict[str, Any] | None = None) -> dict:
        return self._request('GET', path, params=params)

    def get_bytes(
        self,
        path: str,
        params: dict[str, Any] | None = None,
    ) -> bytes:
        url = f"{self.base_url}/{path.lstrip('/')}"
        try:
            response = self.session.get(url, params=params, timeout=self.timeout)
        except requests.ConnectionError as exc:
            raise VoltConnectionError(f'Cannot connect to {url}') from exc
        except requests.Timeout as exc:
            raise VoltTimeoutError(f'Request timed out: {url}') from exc

        _raise_for_status(response, url, path)
        return response.content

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
        url = f"{self.base_url}/{path.lstrip('/')}"
        kwargs.setdefault('timeout', self.timeout)

        try:
            response = self.session.request(method, url, **kwargs)
        except requests.ConnectionError as exc:
            raise VoltConnectionError(f'Cannot connect to {url}') from exc
        except requests.Timeout as exc:
            raise VoltTimeoutError(f'Request timed out: {url}') from exc

        _raise_for_status(response, url, path)
        if response.status_code == 204 or not response.content:
            return None
        try:
            return response.json()
        except ValueError as exc:
            raise VoltAPIError(response.status_code, 'The server answered something that is not JSON', url) from exc

    def download_stream(
        self,
        path: str,
        fallback_name: str,
        dest: str = '.',
        params: dict[str, Any] | None = None,
    ) -> str:
        url = f"{self.base_url}/{path.lstrip('/')}"
        os.makedirs(dest, exist_ok=True)

        with self.session.get(
            url, stream=True, timeout=self.timeout, params=params,
        ) as response:
            _raise_for_status(response, url, path)

            filename = _attachment_name(response.headers.get('Content-Disposition', '')) or fallback_name

            file_path = os.path.join(dest, filename)
            total = int(response.headers.get('Content-Length', 0) or 0)
            downloaded = 0

            with open(file_path, 'wb') as fh:
                for chunk in response.iter_content(chunk_size=8192):
                    if chunk:
                        fh.write(chunk)
                        downloaded += len(chunk)

            logger.info('Downloaded %s (%d bytes)', filename, downloaded)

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
