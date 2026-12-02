from __future__ import annotations

class PluginError(RuntimeError):
    pass

class PluginNotFoundError(PluginError):
    pass

class PluginVerificationError(PluginError):
    pass

class PluginDeprecationWarning(UserWarning):
    """The registry marks the version being installed as deprecated."""

class NetworkError(PluginError):
    pass
