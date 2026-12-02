from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voltsdk.resources.listings import ListingCollection


class _FakeTransport:
    """Writes what ``download_stream`` would, under the name the server would give."""

    def __init__(self) -> None:
        self.calls: list[dict] = []

    def download_stream(self, path: str, fallback_name: str, dest: str = '.', params: dict | None = None,
                        *, filename: str | None = None) -> str:
        self.calls.append({'path': path, 'dest': dest, 'params': params, 'filename': filename})
        os.makedirs(dest, exist_ok=True)
        target = os.path.join(dest, filename or 'server-name.csv')
        Path(target).write_text('id\n1\n', encoding='utf-8')
        return target


class ToCsvTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.transport = _FakeTransport()
        self.listings = ListingCollection(self.transport, '/teams/t/analyses/a/listings', {'kind': 'atoms'})

    def test_writes_the_file_it_was_given(self) -> None:
        target = Path(self.tmp.name) / 'out' / 'atoms.csv'
        written = self.listings.to_csv(str(target))
        self.assertEqual(Path(written), target)
        self.assertEqual(target.read_text(encoding='utf-8'), 'id\n1\n')
        self.assertEqual(self.transport.calls[-1]['params'], {'kind': 'atoms', 'format': 'csv'})

    def test_a_folder_keeps_the_name_the_server_gives(self) -> None:
        written = self.listings.to_csv(self.tmp.name)
        self.assertEqual(Path(written), Path(self.tmp.name) / 'server-name.csv')

    def test_without_a_path_it_lands_in_the_working_folder(self) -> None:
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(self.tmp.name)
        self.assertEqual(self.listings.to_csv(), './server-name.csv')


if __name__ == '__main__':
    unittest.main()
