from __future__ import annotations

import json
import os
import socket
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import sys
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voltsdk.exceptions import (
    VoltAPIError,
    VoltAuthenticationError,
    VoltConnectionError,
    VoltNotFoundError,
    VoltPermissionError,
    VoltTimeoutError,
    VoltValidationError,
)
from voltsdk.http import HttpTransport


class _Server:
    """Answers the way a Readable server does: ``{ data }``, ``{ data, meta }`` or ``{ error }``."""

    def __init__(self) -> None:
        self.requests: list[tuple[str, str, dict]] = []
        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                return

            def _answer(self, status: int, body: object | None = None, headers: dict | None = None, raw: bytes | None = None):
                payload = raw if raw is not None else (b'' if body is None else json.dumps(body).encode())
                self.send_response(status)
                for name, value in (headers or {'Content-Type': 'application/json'}).items():
                    self.send_header(name, value)
                self.send_header('Content-Length', str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def do_GET(self):
                url = urlparse(self.path)
                query = {key: values[0] for key, values in parse_qs(url.query).items()}
                server.requests.append(('GET', url.path, query))
                rows = [{'_id': str(i)} for i in range(5)]

                if url.path == '/api/item':
                    return self._answer(200, {'data': {'_id': 'a', 'name': 'first'}})
                if url.path == '/api/rows':
                    limit, offset = int(query['limit']), int(query['offset'])
                    return self._answer(200, {
                        'data': rows[offset:offset + limit],
                        'meta': {'total': len(rows), 'limit': limit, 'offset': offset, 'columns': [{'label': 'id'}]},
                    })
                if url.path == '/api/plain-list':
                    return self._answer(200, {'data': rows})
                if url.path == '/api/empty':
                    return self._answer(204)
                if url.path == '/api/missing':
                    return self._answer(404, {'error': 'Trajectory::NotFound:t-1'})
                if url.path == '/api/denied':
                    return self._answer(403, {'error': 'Team::Forbidden'})
                if url.path == '/api/signed-out':
                    return self._answer(401, {'error': 'Auth::InvalidToken'})
                if url.path == '/api/conflict':
                    return self._answer(409, {'error': 'Database::UniqueViolation'})
                if url.path == '/api/broken':
                    return self._answer(502, raw=b'<html>bad gateway</html>', headers={'Content-Type': 'text/html'})
                if url.path == '/api/file':
                    return self._answer(200, raw=b'file-bytes', headers={
                        'Content-Type': 'application/zip',
                        'Content-Disposition': "attachment; filename=\"fallback.zip\"; filename*=UTF-8''r%C3%A9sultats%20%28v2%29.zip",
                    })
                if url.path == '/api/escape':
                    return self._answer(200, raw=b'x', headers={
                        'Content-Type': 'application/octet-stream',
                        'Content-Disposition': 'attachment; filename="../../etc/passwd"',
                    })
                if url.path == '/api/slow':
                    time.sleep(0.5)
                    return self._answer(200, raw=b'late')
                if url.path == '/api/cut':
                    # Promises more bytes than it sends, then hangs up mid-download.
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/octet-stream')
                    self.send_header('Content-Length', '1000')
                    self.end_headers()
                    self.wfile.write(b'partial')
                    self.wfile.flush()
                    self.connection.shutdown(socket.SHUT_RDWR)
                    return
                return self._answer(404, {'error': 'Request::NotFound'})

            def do_POST(self):
                url = urlparse(self.path)
                length = int(self.headers.get('Content-Length', 0) or 0)
                body = json.loads(self.rfile.read(length) or b'null')
                server.requests.append(('POST', url.path, body))
                if url.path == '/api/invalid':
                    return self._answer(400, {
                        'error': 'Request::ValidationFailed',
                        'errors': {'name': 'must be at least 1 character'},
                    })
                return self._answer(201, {'data': {'echo': body}})

        self.httpd = HTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def url(self) -> str:
        return f'http://127.0.0.1:{self.httpd.server_address[1]}/api'

    def __enter__(self) -> _Server:
        self.thread.start()
        return self

    def __exit__(self, *_exc) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()


class HttpTransportTests(unittest.TestCase):
    def setUp(self) -> None:
        self.server = _Server().__enter__()
        self.http = HttpTransport(self.server.url, secret_key='vsk_test')

    def tearDown(self) -> None:
        self.server.__exit__()

    def test_answers_the_data_of_an_answer(self) -> None:
        self.assertEqual(self.http.get('/item'), {'_id': 'a', 'name': 'first'})

    def test_posts_json_and_answers_its_data(self) -> None:
        self.assertEqual(self.http.post('/things', json={'name': 'x'}), {'echo': {'name': 'x'}})

    def test_an_answer_without_a_body_is_none(self) -> None:
        self.assertIsNone(self.http.get('/empty'))

    def test_reads_a_page_by_limit_and_offset_with_the_meta_the_server_adds(self) -> None:
        page = self.http.get_page('/rows', {'sortAsc': 'true'}, limit=2, offset=2)
        self.assertEqual([row['_id'] for row in page.items], ['2', '3'])
        self.assertEqual((page.total, page.limit, page.offset), (5, 2, 2))
        self.assertTrue(page.has_more)
        self.assertEqual(page.extra, {'columns': [{'label': 'id'}]})
        self.assertEqual(self.server.requests[-1][2], {'sortAsc': 'true', 'limit': '2', 'offset': '2'})

    def test_a_list_without_meta_is_one_complete_page(self) -> None:
        page = self.http.get_page('/plain-list', limit=2)
        self.assertEqual(len(page.items), 5)
        self.assertFalse(page.has_more)

    def test_a_refusal_carries_its_code_and_detail(self) -> None:
        with self.assertRaises(VoltNotFoundError) as caught:
            self.http.get('/missing')
        self.assertEqual(caught.exception.status_code, 404)
        self.assertEqual(caught.exception.code, 'Trajectory::NotFound')
        self.assertEqual(caught.exception.detail, 't-1')

    def test_a_rejected_body_carries_the_field_messages(self) -> None:
        with self.assertRaises(VoltValidationError) as caught:
            self.http.post('/invalid', json={'name': ''})
        self.assertEqual(caught.exception.code, 'Request::ValidationFailed')
        self.assertEqual(caught.exception.fields, {'name': 'must be at least 1 character'})

    def test_each_status_raises_its_own_error(self) -> None:
        with self.assertRaises(VoltPermissionError):
            self.http.get('/denied')
        with self.assertRaises(VoltAuthenticationError) as signed_out:
            self.http.get('/signed-out')
        self.assertEqual(signed_out.exception.code, 'Auth::InvalidToken')
        with self.assertRaises(VoltAPIError) as conflict:
            self.http.get('/conflict')
        self.assertEqual((conflict.exception.status_code, conflict.exception.code), (409, 'Database::UniqueViolation'))

    def test_an_error_without_a_json_body_still_raises_with_its_status(self) -> None:
        with self.assertRaises(VoltAPIError) as caught:
            self.http.get_bytes('/broken')
        self.assertEqual(caught.exception.status_code, 502)
        self.assertIsNone(caught.exception.code)

    def test_downloads_under_the_rfc5987_name(self) -> None:
        with tempfile.TemporaryDirectory() as dest:
            path = self.http.download_stream('/file', fallback_name='download.zip', dest=dest)
            self.assertEqual(Path(path).name, 'résultats (v2).zip')
            self.assertEqual(Path(path).read_bytes(), b'file-bytes')

    def test_a_download_never_leaves_its_folder(self) -> None:
        with tempfile.TemporaryDirectory() as dest:
            path = self.http.download_stream('/escape', fallback_name='download.bin', dest=dest)
            self.assertEqual(Path(path).parent, Path(dest))
            self.assertEqual(Path(path).name, 'passwd')

    def test_a_download_raises_its_own_error_for_an_unreachable_server(self) -> None:
        unreachable = HttpTransport('http://127.0.0.1:9/api', secret_key='vsk_test')
        with tempfile.TemporaryDirectory() as dest:
            with self.assertRaises(VoltConnectionError):
                unreachable.download_stream('/file', fallback_name='download.zip', dest=dest)

    def test_a_download_raises_its_own_error_when_the_server_is_too_slow(self) -> None:
        impatient = HttpTransport(self.server.url, secret_key='vsk_test', timeout=0.1)
        with tempfile.TemporaryDirectory() as dest:
            with self.assertRaises(VoltTimeoutError):
                impatient.download_stream('/slow', fallback_name='download.bin', dest=dest)

    def test_a_download_cut_short_raises_and_leaves_no_partial_file(self) -> None:
        with tempfile.TemporaryDirectory() as dest:
            with self.assertRaises(VoltConnectionError):
                self.http.download_stream('/cut', fallback_name='download.bin', dest=dest)
            self.assertEqual(os.listdir(dest), [])


if __name__ == '__main__':
    unittest.main()
