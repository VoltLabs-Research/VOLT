from __future__ import annotations

import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voltsdk.http import Page
from voltsdk.resources.base import BaseCollection, BaseResource


class _Item(BaseResource):
    @property
    def value(self) -> int:
        return self._get('value', -1)


class _FakeTransport:
    """Serves a fixed list of rows one limit/offset page at a time, as the server does."""

    def __init__(self, count: int) -> None:
        self.rows = [{'_id': str(i), 'value': i} for i in range(count)]
        self.calls = 0
        self.offsets: list[int] = []

    def get_page(self, path: str, params: dict | None = None, *, limit: int, offset: int = 0) -> Page:
        self.calls += 1
        self.offsets.append(offset)
        return Page(items=self.rows[offset:offset + limit], total=len(self.rows), limit=limit, offset=offset)


def _collection(count: int, page_size: int = 2) -> tuple[BaseCollection, _FakeTransport]:
    transport = _FakeTransport(count)
    collection = BaseCollection(transport, path='/items', resource_cls=_Item, page_size=page_size)
    return collection, transport


class BaseCollectionTests(unittest.TestCase):
    def test_iterates_all_items_in_order(self) -> None:
        collection, _ = _collection(5)
        self.assertEqual([item.value for item in collection], [0, 1, 2, 3, 4])

    def test_second_iteration_uses_cache_without_refetching(self) -> None:
        collection, transport = _collection(5, page_size=2)
        first = [item.value for item in collection]
        calls_after_first = transport.calls
        second = [item.value for item in collection]
        self.assertEqual(first, second)
        self.assertEqual(transport.calls, calls_after_first)

    def test_iteration_wraps_each_item_once(self) -> None:
        collection, _ = _collection(3)
        first_pass = list(collection)
        second_pass = list(collection)
        for a, b in zip(first_pass, second_pass):
            self.assertIs(a, b)

    def test_list_eager_materialization(self) -> None:
        collection, _ = _collection(4)
        self.assertEqual([i.value for i in collection.list()], [0, 1, 2, 3])

    def test_first(self) -> None:
        collection, _ = _collection(3)
        self.assertEqual(collection.first().value, 0)
        empty, _ = _collection(0)
        self.assertIsNone(empty.first())

    def test_exact_multiple_of_page_size_terminates(self) -> None:
        collection, transport = _collection(4, page_size=2)
        self.assertEqual([i.value for i in collection], [0, 1, 2, 3])
        self.assertEqual(transport.offsets, [0, 2])

    def test_asks_for_each_page_by_offset(self) -> None:
        collection, transport = _collection(5, page_size=2)
        list(collection)
        self.assertEqual(transport.offsets, [0, 2, 4])


if __name__ == '__main__':
    unittest.main()
