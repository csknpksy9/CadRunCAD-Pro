# Clerk test-user helper: creates TEST_ users and mints session tokens / sign-in tickets via Clerk Backend API
import os
import uuid
import requests
from dotenv import dotenv_values

_env = dotenv_values("/app/backend/.env")
SK = os.environ.get("CLERK_SECRET_KEY") or _env.get("CLERK_SECRET_KEY")
API = "https://api.clerk.com/v1"
H = {"Authorization": f"Bearer {SK}", "Content-Type": "application/json", "User-Agent": "emergent-test"}


def create_user(tag="a"):
    email = f"test_{tag}_{uuid.uuid4().hex[:8]}+clerk_test@example.com"
    r = requests.post(f"{API}/users", headers=H, json={"email_address": [email], "first_name": "TEST_" + tag,
                                                         "skip_password_requirement": True}, timeout=20)
    r.raise_for_status()
    return r.json()["id"], email


def session_token(user_id):
    r = requests.post(f"{API}/sessions", headers=H, json={"user_id": user_id}, timeout=20)
    r.raise_for_status()
    sid = r.json()["id"]
    t = requests.post(f"{API}/sessions/{sid}/tokens", headers=H, json={"expires_in_seconds": 3600}, timeout=20)
    t.raise_for_status()
    return t.json()["jwt"]


def sign_in_ticket(user_id):
    r = requests.post(f"{API}/sign_in_tokens", headers=H, json={"user_id": user_id, "expires_in_seconds": 3600}, timeout=20)
    r.raise_for_status()
    return r.json()["token"]


def delete_user(user_id):
    requests.delete(f"{API}/users/{user_id}", headers=H, timeout=20)


if __name__ == "__main__":
    import sys
    uid, em = create_user(sys.argv[1] if len(sys.argv) > 1 else "ui")
    print(uid, em, sign_in_ticket(uid))
