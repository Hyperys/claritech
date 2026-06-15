import requests
import json

BASE_URL = "http://127.0.0.1:8000"

def test_login():
    print("Testing Login API...")
    payload = {
        "username": "superadmin",
        "password": "SuperAdmin123"
    }
    r = requests.post(f"{BASE_URL}/api/auth/login", json=payload)
    print("Status code:", r.status_code)
    try:
        response_data = r.json()
        print("Response data:")
        print(json.dumps(response_data, indent=2))
        return response_data.get("token")
    except Exception as e:
        print("Failed to parse response:", r.text)
        return None

def test_me(token):
    if not token:
        print("No token, skipping test_me")
        return
    print("\nTesting Get Me API...")
    headers = {
        "Authorization": f"Bearer {token}"
    }
    r = requests.get(f"{BASE_URL}/api/auth/me", headers=headers)
    print("Status code:", r.status_code)
    try:
        print("Response data:")
        print(json.dumps(r.json(), indent=2))
    except Exception as e:
        print("Failed to parse response:", r.text)

def test_predict(token):
    if not token:
        print("No token, skipping test_predict")
        return
    print("\nTesting Predict API...")
    headers = {
        "Authorization": f"Bearer {token}"
    }
    payload = {
        "ph": 7.4,
        "temp": 26.5,
        "tds": 320.0,
        "od": 6.8
    }
    r = requests.post(f"{BASE_URL}/api/predict", json=payload, headers=headers)
    print("Status code:", r.status_code)
    try:
        print("Response data:")
        print(json.dumps(r.json(), indent=2))
    except Exception as e:
        print("Failed to parse response:", r.text)

if __name__ == "__main__":
    token = test_login()
    test_me(token)
    test_predict(token)
