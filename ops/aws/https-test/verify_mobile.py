"""Offline verification of the original-app AWS HTTPS test APKs."""

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZipFile


BACKEND = "https://api-test.multipleride.com"
ENGINE = "https://engine-test.multipleride.com"
SIGNER = "fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c"
FIREBASE = {
    "customer": ("4a0514b903f1f157c01cca", "com.multipleride.customer", 9),
    "partner": ("021295acd543e8cdc01cca", "com.multipleride.driver", 8),
}
SDK = Path(os.environ["ANDROID_HOME"]) / "build-tools" / "36.0.0"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def sdk_tool(name, *args):
    call = subprocess.run(
        [str(SDK / name), *map(str, args)], capture_output=True, check=True, timeout=35,
    )
    return call.stdout.decode("utf-8", "replace")


def has_text(payload, value):
    return value.encode() in payload or value.encode("utf-16le") in payload


def native_location_target(dex_files):
    publisher = "Lcom/multipleride/driver/location/LocationPublisher;"
    with tempfile.TemporaryDirectory() as directory:
        dex = Path(directory) / "classes.dex"
        for data in dex_files:
            if publisher.encode() not in data:
                continue
            dex.write_bytes(data)
            with subprocess.Popen(
                [str(SDK / "dexdump.exe"), "-d", str(dex)],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                encoding="utf-8", errors="replace",
            ) as process:
                in_publisher = False
                for line in process.stdout:
                    if "Class descriptor" in line:
                        in_publisher = f"'{publisher}'" in line
                    if in_publisher and ENGINE in line:
                        process.terminate()
                        return True
    return False


def verify(role, apk):
    app_id_fragment, package, version_code = FIREBASE[role]
    app_id = f"1:702412484863:android:{app_id_fragment}"
    certificate = sdk_tool("apksigner.bat", "verify", "--print-certs", apk)
    require(re.findall(r"^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})\s*$", certificate, re.M) == [SIGNER],
            "APK signer does not match the Firebase-compatible test certificate")
    badging = sdk_tool("aapt.exe", "dump", "badging", apk)
    identity = re.search(r"^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", badging, re.M)
    require(identity and identity[1] == package and int(identity[2]) == version_code and identity[3].endswith("-aws-https"),
            "Incorrect APK package or test version")
    require(f"launchable-activity: name='{package}.MainActivity'" in badging and "application-debuggable" not in badging,
            "Original non-debug launcher could not be verified")
    require(re.search(r"^native-code: 'arm64-v8a'\s*$", badging, re.M), "Expected an ARM64 APK")
    manifest = sdk_tool("aapt.exe", "dump", "xmltree", apk, "AndroidManifest.xml")
    require("com.google.firebase.auth.internal.RecaptchaActivity" in manifest, "Native Firebase authentication is missing")
    require(re.search(r"android:usesCleartextTraffic[^\n]*0x0\s*$", manifest, re.M),
            "Android manifest does not disable cleartext traffic")
    with ZipFile(apk) as package_zip:
        bundle = package_zip.read("assets/index.android.bundle")
        resources = package_zip.read("resources.arsc")
        dex = [package_zip.read(name) for name in package_zip.namelist() if re.fullmatch(r"classes\d*\.dex", name)]
        require(bundle and dex, "Bundled application code is missing")
        require(has_text(resources, app_id), "Original Firebase registration missing from resources")
        for payload in [bundle, resources, *dex]:
            for forbidden in ("onrender.com", "http://127.0.0.1:23110", "http://127.0.0.1:23111"):
                require(not has_text(payload.lower(), forbidden), "Packaged code contains a Render or USB rehearsal destination")
        require(all(any(has_text(payload, endpoint) for payload in [resources, *dex]) for endpoint in (BACKEND, ENGINE)),
                "The two HTTPS endpoints must come from packaged Android environment values")
        if role == "partner":
            require(native_location_target(dex), "The native Partner publisher does not reference the approved HTTPS Engine")
    result = {
        "status": "PASS",
        "apk_sha256": sha256(apk.read_bytes()).hexdigest(),
        "file": apk.name,
        "package": package,
        "version_code": version_code,
        "version_name": identity[3],
        "architecture": "arm64-v8a",
        "firebase_app_id": app_id,
        "certificate_sha256": SIGNER,
        "backend": BACKEND,
        "engine": ENGINE,
        "render_and_usb_destinations": "absent",
    }
    if role == "partner":
        result["native_location_engine"] = ENGINE
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("role", choices=FIREBASE)
    parser.add_argument("apk", type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.role, args.apk.resolve(strict=True)), indent=2))
