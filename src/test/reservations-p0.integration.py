"""Real draft-only Data API/SQL permissions and concurrency. Never calls Stripe.
Run: python3 src/test/reservations-p0.integration.py
Creates invented, inactive test records in this draft. Immutable attempt evidence remains;
test logins and their access are retained. No production connection or credentials are printed.
"""
import concurrent.futures
import datetime
import os
import secrets
import unittest
import uuid
import requests

URL = "http://127.0.0.1:8001"
SERVICE = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
PUBLIC = os.environ["SUPABASE_PUBLISHABLE_KEY"]
SAFE = "id,restaurant_id,customer_name,phone,email,party_size,starts_at,notes,status,no_show_fee,charged_amount,created_at,updated_at"

def request(method, path, token=SERVICE, body=None, public=False):
    headers = {"apikey": PUBLIC if public else SERVICE, "Authorization": "Bearer " + token,
               "Content-Type": "application/json", "Prefer": "return=representation"}
    return requests.request(method, URL + path, json=body, headers=headers, timeout=30)

def ok(response):
    if response.status_code >= 300:
        # Do not dump request headers, tokens or provider identifiers.
        raise AssertionError("Draft API failed: HTTP " + str(response.status_code) + " code=" + str(response.json().get("code")))
    return response.json() if response.content else None

class ReservationSecurity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.users = {}; cls.tokens = {}; cls.ids = []
        for role in ("outsider", "kitchen", "manager", "agency"):
            email = "p0-" + role + "-" + uuid.uuid4().hex + "@example.com"
            password = secrets.token_urlsafe(32)
            user = ok(request("POST", "/auth/v1/admin/users", body={"email": email, "password": password, "email_confirm": True}))
            cls.users[role] = user["id"]
            session = ok(request("POST", "/auth/v1/token?grant_type=password", body={"email": email, "password": password}, public=True))
            cls.tokens[role] = session["access_token"]
        cls.rid = str(uuid.uuid4())
        ok(request("POST", "/rest/v1/restaurants", body={"id": cls.rid, "slug": "p0-reservations-" + uuid.uuid4().hex[:8], "name": "Contrôle P0 réservations (brouillon)", "menu_key": "vierge", "active": False, "config": {"currency": "EUR"}}))
        for role in ("kitchen", "manager"):
            ok(request("POST", "/rest/v1/restaurant_members", body={"restaurant_id": cls.rid, "user_id": cls.users[role], "role": role}))
        ok(request("POST", "/rest/v1/user_roles", body={"user_id": cls.users["agency"], "role": "admin"}))
        cls.base = cls.reservation()

    @classmethod
    def tearDownClass(cls):
        # Keep every login and role available for further draft verification.
        for uid in cls.users.values():
            user = ok(request("GET", "/auth/v1/admin/users/" + uid))
            if user["id"] != uid:
                raise AssertionError("Draft test access was not retained")

    @classmethod
    def reservation(cls, fee=25, status="confirmed", future=False):
        rid = str(uuid.uuid4()); cls.ids.append(rid)
        starts = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=1 if future else -1)
        body = {"id": rid, "restaurant_id": cls.rid, "customer_name": "Client fictif P0", "phone": "0100000000", "party_size": 2, "starts_at": starts.isoformat(), "status": status, "no_show_fee": fee}
        if fee:
            body.update({"stripe_customer": "cus_fixture", "payment_method": "pm_fixture", "setup_intent": "seti_fixture"})
        ok(request("POST", "/rest/v1/reservations", body=body)); return rid

    def rpc(self, name, data, role=None):
        return request("POST", "/rest/v1/rpc/" + name, token=self.tokens[role] if role else SERVICE, body=data, public=bool(role))

    def claim(self, rid, role="manager"):
        return self.rpc("claim_reservation_charge", {"_reservation_id": rid, "_actor_id": self.users[role], "_provider_fingerprint": "a" * 64})

    def finish(self, attempt, state, pi):
        return self.rpc("finish_reservation_charge", {"_attempt_id": attempt["id"], "_actor_id": self.users["manager"], "_state": state, "_payment_intent": pi})

    def test_01_authorized_read_and_private_projection(self):
        for role in ("kitchen", "manager", "agency"):
            with self.subTest(role=role):
                rows = ok(request("GET", "/rest/v1/reservations?id=eq." + self.base + "&select=" + SAFE, token=self.tokens[role], public=True))
                self.assertEqual(len(rows), 1); self.assertEqual(rows[0]["customer_name"], "Client fictif P0")
                for field in ("stripe_customer", "setup_intent", "payment_method", "charge_ref"):
                    private = request("GET", "/rest/v1/reservations?id=eq." + self.base + "&select=" + field, token=self.tokens[role], public=True)
                    self.assertEqual(private.status_code, 403)
        self.assertEqual(ok(request("GET", "/rest/v1/reservations?id=eq." + self.base + "&select=" + SAFE, token=self.tokens["outsider"], public=True)), [])

    def test_02_direct_updates_forbidden_for_every_browser_role(self):
        for role in self.tokens:
            for field, value in {"status": "cancelled", "no_show_fee": 1, "stripe_customer": "cus_forged", "setup_intent": "seti_forged", "payment_method": "pm_forged", "charged_amount": 1, "charge_ref": "pi_forged"}.items():
                with self.subTest(role=role, field=field):
                    response = request("PATCH", "/rest/v1/reservations?id=eq." + self.base, token=self.tokens[role], public=True, body={field: value})
                    self.assertEqual(response.status_code, 403)
                    self.assertEqual(response.json()["code"], "42501")

    def test_03_browser_rpc_cannot_spoof_an_agency_actor(self):
        for role in self.tokens:
            response = self.rpc("change_reservation_status", {"_reservation_id": self.base, "_actor_id": self.users["agency"], "_status": "cancelled"}, role=role)
            self.assertEqual(response.status_code, 403)
        for role in ("outsider", "kitchen"):
            response = self.rpc("change_reservation_status", {"_reservation_id": self.base, "_actor_id": self.users[role], "_status": "cancelled"})
            self.assertEqual(response.status_code, 403)
            self.assertEqual(self.claim(self.base, role).status_code, 403)

    def test_04_allowed_transitions_and_regression(self):
        for role in ("manager", "agency"):
            for status in ("seated", "cancelled"):
                rid = self.reservation()
                ok(self.rpc("change_reservation_status", {"_reservation_id": rid, "_actor_id": self.users[role], "_status": status}))
                row = ok(request("GET", "/rest/v1/reservations?id=eq." + rid + "&select=status"))[0]
                self.assertEqual(row["status"], status)
                self.assertGreaterEqual(self.claim(rid).status_code, 400)
        for status in ("pending_card", "seated", "cancelled"):
            self.assertGreaterEqual(self.claim(self.reservation(status=status)).status_code, 400)
        self.assertGreaterEqual(self.claim(self.reservation(future=True)).status_code, 400)
        rid = self.reservation(fee=0)
        result = ok(self.claim(rid)); self.assertIsNone(result["attempt"]); self.assertEqual(result["charged"], 0)

    def test_05_atomic_concurrent_claim_and_success_replay(self):
        rid = self.reservation()
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
            claims = list(executor.map(lambda _: ok(self.claim(rid)), range(2)))
        self.assertEqual(sum(c["created"] for c in claims), 1)
        self.assertEqual(claims[0]["attempt"]["id"], claims[1]["attempt"]["id"])
        self.assertEqual(claims[0]["attempt"]["idempotency_key"], claims[1]["attempt"]["idempotency_key"])
        attempt = claims[0]["attempt"]; self.assertEqual(attempt["amount_minor"], 2500); self.assertEqual(attempt["currency"], "eur")
        self.assertGreaterEqual(self.rpc("change_reservation_status", {"_reservation_id": rid, "_actor_id": self.users["manager"], "_status": "cancelled"}).status_code, 400)
        pi = "pi_fixture" + uuid.uuid4().hex
        ok(self.finish(attempt, "succeeded", pi)); ok(self.finish(attempt, "succeeded", pi))
        replay = ok(self.claim(rid)); self.assertFalse(replay["created"]); self.assertEqual(replay["attempt"]["state"], "succeeded"); self.assertEqual(replay["charged"], 25)
        self.assertGreaterEqual(self.finish(attempt, "succeeded", "pi_other").status_code, 400)
        row = ok(request("GET", "/rest/v1/reservations?id=eq." + rid + "&select=status,charged_amount,charge_ref"))[0]
        self.assertEqual(row, {"status": "no_show", "charged_amount": 25, "charge_ref": pi})

    def test_06_uncertain_and_failed_never_allocate_another_key(self):
        for state in ("uncertain", "failed"):
            rid = self.reservation(); first = ok(self.claim(rid)); a = first["attempt"]
            pi = None if state == "uncertain" else "pi_fixture" + uuid.uuid4().hex
            ok(self.finish(a, state, pi))
            replay = ok(self.claim(rid)); self.assertFalse(replay["created"])
            self.assertEqual(replay["attempt"]["idempotency_key"], a["idempotency_key"])
            self.assertEqual(replay["attempt"]["state"], state)
            response = request("PATCH", "/rest/v1/reservation_charge_attempts?id=eq." + a["id"], body={"amount_minor": 1})
            self.assertGreaterEqual(response.status_code, 400)
            for role in self.tokens:
                self.assertEqual(request("GET", "/rest/v1/reservation_charge_attempts?select=id", token=self.tokens[role], public=True).status_code, 403)

if __name__ == "__main__":
    unittest.main(verbosity=2)