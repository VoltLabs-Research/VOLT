from __future__ import annotations

import os
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import pandas as pd
    from voltsdk.http import HttpTransport, Page

class ListingCollection:

    def __init__(
        self,
        client: HttpTransport,
        path: str,
        params: dict | None = None,
    ) -> None:
        self._client = client
        self._path = path
        self._params = params or {}
        self._meta: dict | None = None

    def _fetch(
        self,
        offset: int = 0,
        limit: int = 200,
        sort_asc: bool = True,
    ) -> Page:
        page = self._client.get_page(
            self._path,
            {**self._params, 'sortAsc': sort_asc},
            limit=limit,
            offset=offset,
        )
        if page.extra:
            self._meta = page.extra
        return page

    @property
    def columns(self) -> list[str]:
        if self._meta is None:
            self._fetch(offset=0, limit=1)
        return [c['label'] for c in (self._meta or {}).get('columns', [])]

    def to_dataframe(
        self,
        sort_asc: bool = True,
        columns: list[str] | None = None,
    ) -> pd.DataFrame:
        import pandas as _pd

        all_rows: list[dict] = []
        offset = 0
        while True:
            page = self._fetch(offset=offset, limit=200, sort_asc=sort_asc)
            if not page.items:
                break
            all_rows.extend(page.items)
            offset += len(page.items)
            if not page.has_more:
                break

        df = _pd.DataFrame(all_rows)
        if columns and not df.empty:
            available = [c for c in columns if c in df.columns]
            df = df[available]
        return df

    def to_csv(self, path: str | None = None) -> str:
        """Writes the listing as CSV to ``path``, or under the server's name into ``path`` when it is a
        folder (the working folder when it is omitted). Answers where the file was written."""
        dest, filename = '.', None
        if path and os.path.isdir(path):
            dest = path
        elif path:
            dest, filename = os.path.split(path)
        return self._client.download_stream(
            self._path + '/export',
            fallback_name='listings.csv',
            dest=dest or '.',
            params={**self._params, 'format': 'csv'},
            filename=filename,
        )

    def __repr__(self) -> str:
        return f'<ListingCollection path={self._path!r}>'

class TrajectoryListingProxy:

    def __init__(self, client: HttpTransport, trajectory) -> None:
        self._client = client
        self._trajectory = trajectory

    def to_dataframe(self, **kwargs) -> pd.DataFrame:
        import pandas as _pd

        dfs: list[_pd.DataFrame] = []
        for analysis in self._trajectory.analyses:
            if analysis.raw.get('status') != 'completed':
                continue
            try:
                df = analysis.listings.to_dataframe(**kwargs)
                if not df.empty:
                    df['_analysis'] = analysis.raw.get('pluginDisplayName', '')
                    df['_analysis_id'] = analysis.id
                    dfs.append(df)
            except Exception:
                continue

        if not dfs:
            return _pd.DataFrame()
        return _pd.concat(dfs, ignore_index=True)

    def __repr__(self) -> str:
        return f'<TrajectoryListingProxy trajectory={self._trajectory.id}>'
