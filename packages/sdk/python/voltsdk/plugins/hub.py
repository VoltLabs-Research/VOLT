from __future__ import annotations

import os
from pathlib import Path

from .errors import PluginNotFoundError
from .plugin import Plugin
from .registry import PluginRegistry, _resolve_key

class PluginHub:

    def __init__(
        self,
        registry: PluginRegistry | None = None,
        *,
        url: str | None = None,
        cache_dir: str | os.PathLike[str] | None = None,
        default_publisher: str | None = None,
        token: str | None = None,
    ) -> None:
        self.registry = registry or PluginRegistry(url=url, cache_dir=cache_dir, token=token)
        self.default_publisher = default_publisher

    def list(self) -> list[str]:
        return self.registry.list()

    def versions(self, key: str) -> list[str]:
        return self.registry.versions(self._plugin_key(key))

    def install(self, key: str, version: str | None = None, *, force: bool = False) -> Path:
        return self.registry.install(self._plugin_key(key), version, force=force)

    def uninstall(self, key: str, version: str | None = None) -> None:
        self.registry.uninstall(self._plugin_key(key), version)

    def get(self, key: str, version: str | None = None) -> Plugin:
        plugin_key = self._plugin_key(key)

        # A range or tag names no install folder; what it resolves to does.
        if version is not None and not self.registry.installed(plugin_key, version):
            version = self.registry.resolve(plugin_key, version).version
        installed = self.registry.installed(plugin_key, version)
        root = installed or self.registry.install(plugin_key, version)
        # The install folder is named after the version it holds; `version` may be a range or a tag.
        return Plugin(_canonical_key(plugin_key), root.parent.name, root)

    def __getitem__(self, key: str) -> Plugin:
        return self.get(key)

    def __contains__(self, key: str) -> bool:
        try:
            self.registry.resolve(self._plugin_key(key))
        except (PluginNotFoundError, ValueError):
            return False
        return True

    def _plugin_key(self, key: str) -> str:
        if key.startswith('@') or not self.default_publisher:
            return key
        return f'@{self.default_publisher}/{key}'

    def __repr__(self) -> str:
        return (
            f'<PluginHub url={self.registry.url!r} '
            f'cache={self.registry.cache_dir!s} '
            f'default_publisher={self.default_publisher!r}>'
        )

def _canonical_key(key: str) -> str:
    scope, name = _resolve_key(key)
    return f'@{scope}/{name}'
