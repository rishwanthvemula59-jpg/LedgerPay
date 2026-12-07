from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_model_benchmarks_reported():
    res = client.get("/metrics")
    assert res.status_code == 200
    body = res.json()
    assert len(body["models"]) == 3
    for m in body["models"]:
        assert 0.0 <= m["precision"] <= 1.0
        assert 0.0 <= m["recall"] <= 1.0
        assert 0.0 <= m["f1Score"] <= 1.0
        assert 0.0 <= m["prAuc"] <= 1.0
        assert 0.0 <= m["falsePositiveRate"] <= 1.0


def test_high_risk_scores_higher_than_baseline():
    low = client.post(
        "/score",
        json={
            "amount_minor": 45000,
            "velocity_1h": 1,
            "failed_attempts_24h": 0,
            "new_device": False,
            "payment_method": "upi",
        },
    ).json()
    high = client.post(
        "/score",
        json={
            "amount_minor": 15000000,
            "velocity_1h": 8,
            "failed_attempts_24h": 4,
            "new_device": True,
            "payment_method": "card_credit",
        },
    ).json()
    assert high["composite_score"] > low["composite_score"]
    assert "High transaction ticket" in high["explanation"]
    assert high["dataset_label"] == "synthetic_experimental"
