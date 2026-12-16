"""Authorization subrequest service for the direct AWS HTTPS mobile rehearsal."""

from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
from threading import Lock
from time import monotonic, time
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

import jwt
from cryptography import x509


PROJECT = "multipleride-customer"
ISSUER = f"https://securetoken.google.com/{PROJECT}"
CERTIFICATES = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
LOOKUP = "/v1/customers/check-phone"
UID = re.compile(r"[A-Za-z0-9_-]{1,128}")
PHONE = re.compile(r"\+[1-9][0-9]{7,14}")
BEARER = re.compile(r"Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)")
BACKEND_ROOTS = {"bookings", "chat", "customers", "driver", "drivers", "earnings",
                 "fare", "notifications", "routes", "trips", "wallet"}
ENGINE_ROOTS = {"drivers", "fare", "ride-requests", "rides", "trips"}
RESTRICTED_SEGMENTS = {"admin", "internal", "webhooks", "guardduty", "dev", "test-cancel"}
UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"

# The upstream controllers still validate ownership, payloads, and lifecycle transitions.
CUSTOMER_WRITES = {
    ("POST", "/v1/customers/me"),
    ("PATCH", "/v1/customers/me"),
    ("POST", "/v1/fare/quotes"),
    ("POST", "/v1/routes/road"),
}
PARTNER_WRITES = {
    ("POST", r"/v1/drivers/me"),
    ("POST", r"/v1/driver/routes/road"),
    ("PATCH", r"/v1/drivers/me/onboarding/(?:profile|vehicle-category)"),
    ("POST", r"/v1/drivers/me/onboarding/(?:kyc|vehicles|vehicle-replacements)"),
    ("POST", rf"/v1/drivers/me/onboarding/(?:kyc|vehicles)/{UUID}/(?:submit|documents)"),
    ("POST", rf"/v1/drivers/me/onboarding/(?:kyc|vehicles)/{UUID}/documents/{UUID}/complete"),
    ("PATCH", rf"/v1/drivers/me/onboarding/vehicles/{UUID}"),
    # The Backend collection provider is disabled, leaving cash as the available method.
    ("POST", rf"/v1/trips/{UUID}/collections"),
}
ENGINE_PARTNER_WRITES = {
    ("POST", rf"/rides/{UUID}/(?:accept|reject)"),
    ("POST", rf"/trips/{UUID}/(?:arrive|pickup/verify-otp|start|refresh|complete)"),
    ("POST", rf"/trips/{UUID}/(?:stop/(?:arrive|verify-otp|confirm-delivery|fail)|drop/start)"),
    ("POST", rf"/trips/{UUID}/stops/{UUID}/proof(?:/{UUID}/complete)?"),
}
ENGINE_SHARED_WRITES = {
    ("POST", rf"/(?:rides|trips)/{UUID}/cancel"),
}


@dataclass(frozen=True)
class TestIdentities:
    customer_uid: str
    partner_uid: str
    customer_phone: str

    @classmethod
    def load(cls, path):
        values = json.loads(Path(path).read_text(encoding="utf-8-sig"))
        if not isinstance(values, dict) or set(values) != {
            "customer_uid", "partner_uid", "customer_phone",
        }:
            raise ValueError("Tester configuration has unexpected fields")
        if not all(isinstance(value, str) for value in values.values()):
            raise ValueError("Tester configuration values must be strings")
        if not UID.fullmatch(values["customer_uid"]) or not UID.fullmatch(values["partner_uid"]):
            raise ValueError("Tester configuration contains an invalid Firebase UID")
        if not PHONE.fullmatch(values["customer_phone"]):
            raise ValueError("Tester lookup number must be in E.164 format")
        return cls(**values)


class SigningKeys:
    def __init__(self):
        self.lock = Lock()
        self.keys = {}
        self.expires = 0.0
        self.retry_at = 0.0

    def get(self, key_id):
        with self.lock:
            now = monotonic()
            if now >= self.expires:
                if now < self.retry_at:
                    raise OSError("Firebase signing keys temporarily unavailable")
                self.retry_at = now + 10
                with urlopen(CERTIFICATES, timeout=4) as response:
                    if response.geturl() != CERTIFICATES:
                        raise OSError("Unexpected signing-key source")
                    raw = response.read(65537)
                    if len(raw) > 65536:
                        raise OSError("Unexpected signing-key response size")
                    max_age = re.search(r"(?:^|,)\s*max-age=(\d+)", response.headers["Cache-Control"] or "")
                    age = int(response.headers.get("Age", "0"))
                    ttl = min(21600, int(max_age[1]) if max_age else 60) - max(0, age)
                    self.keys = {
                        kid: x509.load_pem_x509_certificate(pem.encode("ascii")).public_key()
                        for kid, pem in json.loads(raw).items()
                    }
                    if not self.keys or ttl <= 0:
                        raise OSError("No currently valid Firebase signing keys")
                    self.expires = monotonic() + ttl
            return self.keys.get(key_id)


def verified_subject(authorization, keys):
    bearer = BEARER.fullmatch(authorization) if len(authorization) <= 8192 else None
    if not bearer:
        raise jwt.InvalidTokenError()
    header = jwt.get_unverified_header(bearer[1])
    kid = header.get("kid")
    if header.get("alg") != "RS256" or not isinstance(kid, str) or len(kid) > 128:
        raise jwt.InvalidTokenError()
    key = keys.get(kid)
    if key is None:
        raise jwt.InvalidTokenError()
    claims = jwt.decode(
        bearer[1], key, algorithms=["RS256"], issuer=ISSUER, audience=PROJECT,
        options={"require": ["exp", "iat", "aud", "iss", "sub", "auth_time"]},
    )
    subject = claims["sub"]
    sign_in = claims.get("firebase")
    if (claims["aud"] != PROJECT
            or not isinstance(subject, str) or not UID.fullmatch(subject)
            or any(type(claims[field]) is not int for field in ("exp", "iat", "auth_time"))
            or not 0 < claims["auth_time"] <= time()
            or not isinstance(sign_in, dict) or sign_in.get("sign_in_provider") != "phone"):
        raise jwt.InvalidTokenError()
    return subject


def authorize(service, method, request_uri, authorization, identities, keys):
    if not request_uri.startswith("/") or len(request_uri) > 4096:
        return 403
    try:
        target = urlsplit(request_uri)
    except ValueError:
        return 403
    path = target.path
    if (target.netloc or target.fragment or not re.fullmatch(r"/[A-Za-z0-9_~./=-]*", path)
            or "//" in path or any(segment in {".", ".."} for segment in path.split("/"))):
        return 403

    if service == "backend" and path.rstrip("/").lower() == LOOKUP:
        if path != LOOKUP:
            return 403
        try:
            phone = parse_qs(target.query, strict_parsing=True, max_num_fields=1)
        except ValueError:
            return 403
        return 204 if method == "GET" and phone == {"phone": [identities.customer_phone]} else 403

    parts = path.lower().split("/")[1:]
    if RESTRICTED_SEGMENTS.intersection(parts):
        return 403
    if service == "backend":
        mobile_route = len(parts) > 1 and parts[0] == "v1" and parts[1] in BACKEND_ROOTS
    elif service == "engine":
        mobile_route = bool(parts) and parts[0] in ENGINE_ROOTS
    else:
        return 403
    if not mobile_route:
        return 403

    try:
        subject = verified_subject(authorization, keys)
    except jwt.InvalidTokenError:
        return 401
    if subject not in {identities.customer_uid, identities.partner_uid}:
        return 403
    if method in {"GET", "HEAD"}:
        return 204

    if target.query:
        return 403
    is_customer = subject == identities.customer_uid
    if service == "backend":
        if is_customer:
            return 204 if (method, path) in CUSTOMER_WRITES else 403
        allowed = PARTNER_WRITES
    else:
        if is_customer and (method, path) in {("POST", "/rides"), ("POST", "/fare/estimate-multi")}:
            return 204
        if not is_customer and method == "PATCH" and path in {
            f"/drivers/{subject}/availability", f"/drivers/{subject}/location",
            f"/drivers/{subject}/vehicle",
        }:
            return 204
        allowed = ENGINE_SHARED_WRITES if is_customer else ENGINE_SHARED_WRITES | ENGINE_PARTNER_WRITES
    if any(method == verb and re.fullmatch(pattern, path) for verb, pattern in allowed):
        return 204
    return 403


class RequestHandler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        status = 403
        if self.path == "/authorize":
            try:
                status = authorize(
                    self.headers.get("X-Test-Service", ""), self.headers.get("X-Test-Method", ""),
                    self.headers.get("X-Test-URI", ""), self.headers.get("Authorization", ""),
                    self.server.identities, self.server.signing_keys,
                )
            except (OSError, ValueError, TypeError):
                status = 503
        self.send_response(status)
        if status == 401:
            self.send_header("WWW-Authenticate", "Bearer")
        self.send_header("Content-Length", "0")
        self.end_headers()


class TestGateServer(ThreadingHTTPServer):
    def handle_error(self, _request, _client_address):
        # Tracebacks may contain authentication or query input.
        pass


if __name__ == "__main__":
    credential = Path(os.environ["CREDENTIALS_DIRECTORY"]) / "test-identities.json"
    try:
        identities = TestIdentities.load(credential)
    except (OSError, ValueError):
        raise SystemExit("Missing or invalid tester configuration") from None
    with TestGateServer(("127.0.0.1", 23112), RequestHandler) as server:
        server.identities = identities
        server.signing_keys = SigningKeys()
        server.serve_forever()
