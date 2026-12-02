from __future__ import annotations

import os
import unittest
from pathlib import Path
import sys
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voltsdk.client import VoltClient


class BaseUrlTests(unittest.TestCase):
    def _client(self, **env: str) -> VoltClient:
        with mock.patch.dict(os.environ, {'VOLT_SECRET_KEY': 'vsk_test', **env}, clear=True):
            return VoltClient()

    def test_an_origin_gets_the_api_root(self) -> None:
        self.assertEqual(self._client(VOLT_BASE_URL='https://volt.example.com/')._base_url, 'https://volt.example.com/api')

    def test_an_api_root_is_kept(self) -> None:
        self.assertEqual(self._client(VOLT_BASE_URL='http://volt:8000/api')._base_url, 'http://volt:8000/api')

    def test_only_volt_base_url_names_the_server(self) -> None:
        # JupyterHub's own API is not VOLT's; a kernel gets VOLT_BASE_URL from the server.
        with self.assertRaisesRegex(ValueError, 'VOLT_BASE_URL'):
            self._client(JUPYTERHUB_API_URL='http://hub:8081/hub/api')

if __name__ == '__main__':
    unittest.main()
