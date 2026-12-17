import unittest
from time import time

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from test_gate import ISSUER, PROJECT, TestIdentities, authorize


class TestGateway(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.keys = {"fixture": cls.private_key.public_key()}
        cls.identities = TestIdentities("customer-fixture", "partner-fixture", "+15550100001")

    def token(self, subject, **overrides):
        now = int(time())
        claims = {
            "iss": ISSUER, "aud": PROJECT, "sub": subject, "exp": now + 60,
            "iat": now - 15, "auth_time": now - 15, "firebase": {"sign_in_provider": "phone"},
        } | overrides
        return "Bearer " + jwt.encode(claims, self.private_key, algorithm="RS256", headers={"kid": "fixture"})

    def request(self, service, method, path, token=""):
        return authorize(service, method, path, token, self.identities, self.keys)

    def test_verified_tester_can_read_both_services(self):
        token = self.token("partner-fixture")
        self.assertEqual(204, self.request("backend", "GET", "/v1/drivers/me/onboarding", token))
        self.assertEqual(204, self.request("engine", "GET", "/trips/active/driver/partner-fixture", token))

    def test_invalid_expired_wrong_project_and_non_phone_tokens_rejected(self):
        cases = ["", "Bearer abc.def.ghi", self.token("partner-fixture", exp=int(time())-1),
                 self.token("partner-fixture", aud="wrong-project"),
                 self.token("partner-fixture", firebase={"sign_in_provider": "password"})]
        for token in cases:
            self.assertEqual(401, self.request("backend", "GET", "/v1/drivers/me", token))

    def test_verified_unapproved_identity_is_denied(self):
        self.assertEqual(403, self.request("engine", "GET", "/rides/recovery", self.token("other")))

    def test_lookup_only_accepts_configured_number_and_canonical_path(self):
        base = "/v1/customers/check-phone"
        self.assertEqual(204, self.request("backend", "GET", base + "?phone=%2B15550100001"))
        for path in (base + "?phone=%2B15550100002", base + "?phone=%2B15550100001&phone=%2B15550100002",
                     base.upper() + "?phone=%2B15550100002", base + "/?phone=%2B15550100002"):
            self.assertEqual(403, self.request("backend", "GET", path, self.token("customer-fixture")))

    def test_writes_are_limited_to_role_and_ride_lifecycle(self):
        customer = self.token("customer-fixture")
        partner = self.token("partner-fixture")
        ride = "df64548c-68bf-44df-9a7f-9a05645fadbd"
        for service, method, path, allowed, denied in (
            ("backend", "POST", "/v1/customers/me", customer, partner),
            ("backend", "PATCH", "/v1/customers/me", customer, partner),
            ("backend", "POST", "/v1/fare/quotes", customer, partner),
            ("backend", "POST", "/v1/drivers/me", partner, customer),
            ("backend", "PATCH", "/v1/drivers/me/onboarding/profile", partner, customer),
            ("backend", "POST", f"/v1/drivers/me/onboarding/kyc/{ride}/documents", partner, customer),
            ("backend", "POST", f"/v1/trips/{ride}/collections", partner, customer),
            ("engine", "PATCH", "/drivers/partner-fixture/location", partner, customer),
            ("engine", "POST", "/rides", customer, partner),
            ("engine", "POST", f"/rides/{ride}/accept", partner, customer),
            ("engine", "POST", f"/trips/{ride}/pickup/verify-otp", partner, customer),
            ("engine", "POST", f"/trips/{ride}/complete", partner, customer),
        ):
            self.assertEqual(204, self.request(service, method, path, allowed))
            self.assertEqual(403, self.request(service, method, path, denied))
            self.assertEqual(401, self.request(service, method, path))
        for service, method, path in (
            ("backend", "POST", "/v1/drivers/me?x=1"),
            ("backend", "POST", "/v1/wallet/topups"),
            ("backend", "POST", f"/v1/bookings/{ride}/payment"),
            ("backend", "PATCH", f"/v1/admin/onboarding/kyc/{ride}/verify"),
            ("backend", "POST", "/v1/onboarding/guardduty/events"),
            ("engine", "PATCH", "/drivers/another/location"),
            ("engine", "POST", f"/trips/{ride}/test-cancel"),
        ):
            self.assertEqual(403, self.request(service, method, path, partner))

    def test_admin_internal_and_ambiguous_paths_are_denied(self):
        token = self.token("partner-fixture")
        for path in ("/v1/admin/onboarding", "/v1/internal/drivers", "/v1/webhooks",
                     "/v1/onboarding/guardduty", "/v1/drivers/../admin", "/v1/%64rivers/me"):
            self.assertEqual(403, self.request("backend", "GET", path, token))

    def test_only_role_matched_road_calculations_can_post(self):
        customer = self.token("customer-fixture")
        partner = self.token("partner-fixture")
        for path, owner, other in (
            ("/v1/routes/road", customer, partner),
            ("/v1/driver/routes/road", partner, customer),
        ):
            self.assertEqual(204, self.request("backend", "POST", path, owner))
            self.assertEqual(403, self.request("backend", "POST", path, other))
            self.assertEqual(401, self.request("backend", "POST", path))
            self.assertEqual(403, self.request("backend", "POST", path + "?anything=true", owner))


if __name__ == "__main__":
    unittest.main()
