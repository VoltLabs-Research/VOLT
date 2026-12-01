from __future__ import annotations

class VoltError(Exception):
    pass

class VoltAPIError(VoltError):
    """An answer the server refused.

    ``code`` is the server's error code without its detail (``Trajectory::NotFound``),
    ``detail`` what followed it (``Trajectory::NotFound:<id>`` gives ``<id>``), and
    ``fields`` the per-field messages of a body the server did not accept.
    """

    def __init__(
        self,
        status_code: int,
        message: str,
        url: str = '',
        *,
        code: str | None = None,
        detail: str | None = None,
        fields: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self.url = url
        self.server_message = message
        self.code = code
        self.detail = detail
        self.fields = fields or {}
        suffix = f' ({url})' if url else ''
        super().__init__(f'{status_code}: {message}{suffix}')

class VoltAuthenticationError(VoltAPIError):
    pass

class VoltPermissionError(VoltAPIError):
    pass

class VoltNotFoundError(VoltAPIError):
    pass

class VoltConnectionError(VoltError):
    pass

class VoltTimeoutError(VoltError):
    pass

class VoltValidationError(VoltAPIError):
    pass
