from __future__ import annotations

import subprocess
import sys
import textwrap
import unittest
from pathlib import Path

SDK_ROOT = Path(__file__).resolve().parents[1]

# Runs in a fresh interpreter with the native encoder hidden, as on a machine that installed voltsdk
# without the [spatial] extra.
WITHOUT_ENCODER = textwrap.dedent("""
    import sys
    sys.modules['volt_spatial_assembler'] = None
    sys.path.insert(0, {root!r})
    import voltsdk
    from voltsdk import VoltClient, open_in_volt
    try:
        voltsdk.SpatialAssembler
    except ImportError as error:
        print(error)
""")


class OptionalSpatialTests(unittest.TestCase):
    def test_the_sdk_imports_without_the_encoder_and_says_how_to_get_it(self) -> None:
        result = subprocess.run(
            [sys.executable, '-c', WITHOUT_ENCODER.format(root=str(SDK_ROOT))],
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn('voltsdk[spatial]', result.stdout)


if __name__ == '__main__':
    unittest.main()
