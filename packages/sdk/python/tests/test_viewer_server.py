from __future__ import annotations

from contextlib import contextmanager
from functools import partial
import gzip
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voltsdk.viewer_server import ViewerRequestHandler


@contextmanager
def _serving(directory: str):
    """Serves ``directory`` with the viewer handler and answers its base URL."""
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(ViewerRequestHandler, directory=directory))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f'http://127.0.0.1:{server.server_address[1]}'
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


class ViewerServerTests(unittest.TestCase):
    def test_options_reflects_origin_for_credentialed_cors(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, _serving(tmp) as base_url:
            request = Request(
                f'{base_url}/model.glb',
                method='OPTIONS',
                headers={
                    'Origin': 'https://app.voltcloud.dev',
                    'Access-Control-Request-Headers': 'authorization,x-trace-id',
                },
            )

            with urlopen(request, timeout=5) as response:
                self.assertEqual(response.status, 204)
                self.assertEqual(
                    response.headers.get('Access-Control-Allow-Origin'),
                    'https://app.voltcloud.dev',
                )
                self.assertEqual(
                    response.headers.get('Access-Control-Allow-Credentials'),
                    'true',
                )
                self.assertEqual(
                    response.headers.get('Access-Control-Allow-Headers'),
                    'authorization,x-trace-id',
                )

    def test_stored_models_are_sent_gzip_encoded(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / 'frame.glb.gz').write_bytes(gzip.compress(b'glTF-model'))
            with _serving(tmp) as base_url, urlopen(f'{base_url}/frame.glb.gz', timeout=5) as response:
                self.assertEqual(response.headers.get('Content-Encoding'), 'gzip')
                self.assertEqual(response.headers.get('Content-Type'), 'model/gltf-binary')
                self.assertEqual(gzip.decompress(response.read()), b'glTF-model')


if __name__ == '__main__':
    unittest.main()
