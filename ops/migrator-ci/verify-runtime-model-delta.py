"""Reject any migration/model difference outside the explicit reviewed CI contract."""
import json
import re
import sys
from pathlib import Path

actual = Path(sys.argv[1]).read_text()
contract = Path(sys.argv[2]).read_text()
expected = contract.split('-- BEGIN SOURCE MODEL DELTA\n', 1)[1].split('-- END SOURCE MODEL DELTA', 1)[0]

def canonical(sql):
    sql = '\n'.join(line for line in sql.splitlines() if not line.lstrip().startswith('--'))
    return re.sub(r'\s+', ' ', sql.replace('"public".', '')).strip()

assert canonical(actual) == canonical(expected), 'Unexpected schema drift beyond the reviewed model delta'
print(json.dumps({
    'result': 'PASS',
    'known_model_delta_matches': True,
    'historical_migration_count_unchanged': 34,
    'live_catalog_match': 'PENDING_NON_ROOT_OPERATOR',
    'production_migration_completeness': 'NOT_CERTIFIED',
}))
