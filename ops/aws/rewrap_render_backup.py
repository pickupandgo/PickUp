"""Re-encrypt the backup for a Recovery EC2 public age recipient, in memory."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def run_age(argv, payload):
    result = subprocess.run(argv, input=payload, capture_output=True, timeout=45)
    if result.returncode:
        raise RuntimeError("age could not process the protected backup")
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--age", required=True)
    parser.add_argument("--backup-dir", type=Path, required=True)
    parser.add_argument("--recipient", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"age1[a-z0-9]{58}", args.recipient):
        parser.error("Specify the Recovery EC2 classic public age recipient")
    identity = sys.stdin.buffer.read(8192)
    if not identity.startswith(b"AGE-SECRET-KEY-"):
        parser.error("The protected local age identity is unavailable")
    name = "sanitized-backup-manifest.json"
    manifest = json.loads((args.backup_dir / name).read_text(encoding="utf-8"))
    destination = Path(tempfile.mkdtemp(prefix="recovery-transfer-", dir=args.backup_dir.parent))
    for service, db in manifest["archives"].items():
        if {entry["file"] for entry in db["files"]} != {f"{service}.dump.age", f"{service}.audit.jsonl.age"}:
            raise RuntimeError("Unexpected filenames in the protected backup manifest")
        for item in db["files"]:
            archive = args.backup_dir / item["file"]
            if hashlib.sha256(archive.read_bytes()).hexdigest() != item["ciphertext_sha256"]:
                raise RuntimeError("Original encrypted backup does not match its manifest")
            data = run_age([args.age, "--decrypt", "-i", "-", str(archive)], identity)
            if hashlib.sha256(data).hexdigest() != item["authenticated_plaintext_sha256"]:
                raise RuntimeError("Original archive content failed authentication")
            out = destination / item["file"]
            run_age([args.age, "--encrypt", "-r", args.recipient, "-o", str(out)], data)
            item["ciphertext_sha256"] = hashlib.sha256(out.read_bytes()).hexdigest()
            item["encrypted_bytes"] = out.stat().st_size
    (destination / name).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(destination)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError, KeyError) as error:
        detail = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        raise SystemExit(f"Recovery re-encryption stopped: {detail}")
