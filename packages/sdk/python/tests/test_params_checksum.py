from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from voltsdk.plugins.interface import params_checksum

# Parameter tables and the checksum `vpm seal` writes for them (checked with vpm's
# verifySealed). voltsdk refuses a plugin whose checksum it computes differently, so both
# must hash the same bytes: unicode escaped as \\uXXXX, keys sorted, and option keys vpm's
# descriptor schema drops (here "note") left out.
VECTORS = [
    ([{"flag": "--cutoff", "type": "float", "default": "3.2"}],
     'sha256:c6fb8a27141c1accd2f4dcbc06e0b7e66bae81c1753319983188a26f73216325'),
    ([{"flag": "--lattice", "type": "enum", "values": ["fcc", "bcc"], "help": "Gitter f\u00fcr \u00c5 \u2013 \u201cquoted\u201d\n\ttab \ud83d\ude00"}],
     'sha256:bc17c8fc5a9889bad5d3cdbd797dc9db74d0ec3e95a17b8bf07b375d35fdae0d'),
    ([{"flag": "--mode", "type": "string", "default": "x", "note": "dropped by vpm"}, {"flag": "--n_max", "type": "int", "bundleDefault": "4"}],
     'sha256:c9e2780a4771a5debc794faeab22e2bc877d3971459acbfb0ce437690a962952'),
    ([],
     'sha256:4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'),
]


class ParamsChecksumTests(unittest.TestCase):
    def test_matches_vpm_seal(self) -> None:
        for options, expected in VECTORS:
            with self.subTest(options=options):
                self.assertEqual(params_checksum(options), expected)


if __name__ == '__main__':
    unittest.main()
