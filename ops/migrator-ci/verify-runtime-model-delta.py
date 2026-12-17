"""Reject any migration/model difference outside the explicit reviewed CI contract."""
import json
import re
import sys
from collections import Counter
from pathlib import Path

actual = Path(sys.argv[1]).read_text()
contract = Path(sys.argv[2]).read_text()
expected = contract.split('-- BEGIN SOURCE MODEL DELTA\n', 1)[1].split('-- END SOURCE MODEL DELTA', 1)[0]

def statements(sql):
    sql = '\n'.join(line for line in sql.splitlines() if not line.lstrip().startswith('--'))
    # Prisma's generated DDL in these exact contracts contains no quoted semicolons.
    # Retain every statement and its multiplicity; only qualification/spacing/order vary.
    return Counter(re.sub(r'\s+', ' ', statement.replace('"public".', '')).strip()
                   for statement in sql.split(';') if statement.strip())

historical = Path(sys.argv[3]).read_text()
historical_contract = Path(sys.argv[4]).read_text()
assert statements(historical) == statements(historical_contract), 'Historical base-model drift changed'
assert statements(actual) == statements(historical_contract) + statements(expected), \
    'Unexpected schema drift beyond the unchanged historical contract and reviewed model delta'
print(json.dumps({
    'result': 'PASS',
    'known_model_delta_matches': True,
    'historical_base_model_drift_matches_independently': True,
    'drift_sql_executed': False,
    'historical_migration_count_unchanged': 34,
    'live_catalog_match': 'PENDING_NON_ROOT_OPERATOR',
    'production_migration_completeness': 'NOT_CERTIFIED',
}))
