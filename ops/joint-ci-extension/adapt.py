"""Apply the registration scenario to the pinned local joint fixture before it starts."""
import shutil
import sys
from pathlib import Path

fixture = Path(sys.argv[1])


def replace(name, old, new):
    p = fixture / name
    source = p.read_text()
    if source.count(old) != 1:
        raise RuntimeError(f"Fixture change requires review: {name}, {old!r}")
    p.write_text(source.replace(old, new))


shutil.copyfile(Path(__file__).with_name("registration.cjs"), fixture / "registration.cjs")
replace("gateway.cjs", "            auth_time: now,\n",
        """            auth_time: now,
            ...(/^\\+1555555(?:0100|903[12])$/.test(body.phoneNumber || '')
                ? { phone_number: body.phoneNumber } : {}),
""")

replace("gateway.cjs", r"|wallet|admin\/wallets",
        r"|customers\/me|drivers\/me(?:\/onboarding(?:\/[a-z0-9-]+)*)?|admin\/onboarding\/(?:documents\/(?:KYC|VEHICLE)\/[0-9a-f-]{36}\/review|kyc\/[0-9a-f-]{36}\/verify|vehicles\/[0-9a-f-]{36}\/review|drivers\/[0-9a-f-]{36}\/decision)|wallet|admin\/wallets")
prefix = r"/^\/mr-proof-ci\/(?:delivery-proofs|onboarding\/(?:kyc|vehicle))\//"
for name in ("storage.cjs", "scanner.cjs"):
    replace(name, "!u.pathname.startsWith('/mr-proof-ci/delivery-proofs/')", f"!{prefix}.test(u.pathname)")
replace("storage.cjs",
        r"if (!/^delivery-proofs\/[a-f0-9-]+\/\d+\/[a-f0-9-]+$/.test(object))",
        r"if (!/^(?:delivery-proofs\/[a-f0-9-]{36}\/\d+|onboarding\/(?:kyc|vehicle)\/[a-f0-9-]{36}\/[a-f0-9-]{36})\/[a-f0-9-]{36}$/.test(object))")

replace("evidence.py", "'MANUAL_KYC_ENABLED':'false'", "'MANUAL_KYC_ENABLED':'true'")
replace("preflight.cjs", "MANUAL_KYC_ENABLED: 'false'", "MANUAL_KYC_ENABLED: 'true', ONBOARDING_MINIMUM_AGE: '18'")
replace("evidence.py", "'MANUAL_KYC_ENABLED':'true'", "'MANUAL_KYC_ENABLED':'true','ONBOARDING_MINIMUM_AGE':'18'")
replace("evidence.py", "'proof-permissions','after-backend-restart'",
        "'proof-permissions','registration','after-registration-restart','after-backend-restart'")
replace("run.sh", "phase background-workers-disabled-observation",
        """phase authenticated-registration-onboarding-and-trip
helper core "$engine" engine /ci/tests.cjs registration > "$out/registration.json"
python3 - "$out/registration.json" "$state/state.json" <<'STATE'
import json, pathlib, sys
result = json.loads(pathlib.Path(sys.argv[1]).read_text())
assert result['result'] == 'PASS'
p = pathlib.Path(sys.argv[2])
next_state = p.with_name('state.next.json')
try:
    next_state.write_text(json.dumps(result['state']))
    next_state.chmod(0o444)
    next_state.replace(p)
finally:
    next_state.unlink(missing_ok=True)
STATE
phase restart-authenticated-journey-and-reconnect
docker restart --time 10 "$prefix-backend" "$prefix-engine" >/dev/null
docker run --rm --name "$prefix-helper" "${common[@]}" --network "container:$prefix-core" \\
  --memory 384m --memory-swap 384m --cpus .5 --pids-limit 64 --env-file "$state/engine.env" \\
  --mount "type=bind,source=$scripts,target=/ci,readonly" \\
  --mount "type=bind,source=$state/ca.pem,target=/ci-ca.pem,readonly" \\
  --mount "type=bind,source=$state/state.json,target=/state.json,readonly" --entrypoint node "$engine" \\
  /ci/tests.cjs after-registration-restart > "$out/after-registration-restart.json"
phase background-workers-disabled-observation""")

tests = fixture / "tests.cjs"
source = tests.read_text()
start = source.index("async function business()")
end = source.index("async function faults()", start)
business = source[start:end]
for path in ("/drivers/ci_driver/location", "/drivers/ci_driver/availability", "/ride-requests/ci_driver"):
    assert business.count(repr(path)) == 1, path
    business = business.replace(repr(path), "`" + path.replace('ci_driver', '${subjects.driver}') + "`")
tests.write_text(source[:start] + business + source[end:])
replace("tests.cjs", "  else if (mode === 'faults') await faults();",
        """  else if (mode === 'registration') {
    await require('./registration.cjs')({ check, back, request, subjects, tokens, ready, mint });
    if (checks.every((entry) => entry.result === 'PASS')) {
      await business();
      await check('newly registered Customer can read completed trip history', async () => {
        const history = await eng('GET', '/trips/history/customer/' + subjects.customer, 'customer');
        a.ok(JSON.stringify(history).includes(state.tripId));
      });
      await check('newly registered Driver can read completed trip history', async () => {
        const history = await eng('GET', '/trips/history/driver/' + subjects.driver, 'driver');
        a.ok(JSON.stringify(history).includes(state.tripId));
      });
    }
  }
  else if (mode === 'faults') await faults();""")

replace("tests.cjs",
        "  state = JSON.parse(require('node:fs').readFileSync('/state.json', 'utf8'));",
        """  state = JSON.parse(require('node:fs').readFileSync('/state.json', 'utf8'));
  if (mode === 'after-registration-restart') {
    subjects.customer = 'ci_registered_customer';
    subjects.driver = 'ci_registered_driver';
  }""")
replace("tests.cjs", "/^after-(backend|engine|storage)-restart$/", "/^after-(backend|engine|storage|registration)-restart$/")
replace("tests.cjs", "mode === 'business' ? { state }", "['business', 'registration'].includes(mode) ? { state }")
