"""File-only regression checks; no database or provider access."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent
CONTRACT = ROOT.parent / 'ci' / 'runtime-model-contract.sql'
BASELINE = ROOT / 'historical-model-drift.sql'
MODEL = CONTRACT.read_text().split('-- BEGIN SOURCE MODEL DELTA\n')[1].split('-- END SOURCE MODEL DELTA')[0]
HISTORICAL = BASELINE.read_text()


class ModelDeltaContract(unittest.TestCase):
    def check(self, actual, baseline, succeeds):
        with tempfile.TemporaryDirectory() as temp:
            actual_file, baseline_file = [Path(temp) / name for name in ['actual.sql', 'baseline.sql']]
            actual_file.write_text(actual)
            baseline_file.write_text(baseline)
            result = subprocess.run([sys.executable, str(ROOT / 'verify-runtime-model-delta.py'),
                                     str(actual_file), str(CONTRACT), str(baseline_file), str(BASELINE)],
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode == 0, succeeds, result.stderr)

    def test_exact_observation(self):
        self.check(HISTORICAL + MODEL, HISTORICAL, True)

    def test_unknown_destructive_statement(self):
        self.check(HISTORICAL + MODEL + 'DROP TABLE "drivers";', HISTORICAL, False)

    def test_changed_fk_action(self):
        self.check((HISTORICAL + MODEL).replace('ON DELETE RESTRICT', 'ON DELETE CASCADE', 1), HISTORICAL, False)

    def test_missing_model_delta(self):
        self.check(HISTORICAL, HISTORICAL, False)

    def test_duplicate_statement(self):
        self.check(HISTORICAL + MODEL + MODEL, HISTORICAL, False)

    def test_historical_base_changed(self):
        self.check(HISTORICAL + MODEL, HISTORICAL + 'DROP TABLE "drivers";', False)


if __name__ == '__main__':
    unittest.main()
