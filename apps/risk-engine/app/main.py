from fastapi import FastAPI
from pydantic import BaseModel, Field
from .models import SyntheticRiskEnsemble

app = FastAPI(
    title="LedgerPay Risk Intelligence Engine",
    version="1.0.0",
    description="Experimental synthetic ML scoring and deterministic signal explanation service.",
)

ensemble = SyntheticRiskEnsemble()


class ScoreRequest(BaseModel):
    amount_minor: int = Field(..., ge=1)
    velocity_1h: int = Field(0, ge=0)
    failed_attempts_24h: int = Field(0, ge=0)
    new_device: bool = False
    payment_method: str = "upi"


@app.get("/health")
def health():
    return {"status": "healthy", "service": "ledgerpay-risk-engine", "mode": "experimental_synthetic"}


@app.get("/metrics")
def get_model_metrics():
    return {
        "datasetNote": "Evaluated on 2,000 synthetic labeled sandbox transactions (25% holdout split). Experimental advisory only.",
        "models": [
            {
                "name": m.name,
                "precision": m.precision,
                "recall": m.recall,
                "f1Score": m.f1_score,
                "prAuc": m.pr_auc,
                "falsePositiveRate": m.false_positive_rate,
            }
            for m in ensemble.benchmarks
        ],
    }


@app.post("/score")
def score_payment(req: ScoreRequest):
    return ensemble.score_transaction(
        amount_minor=req.amount_minor,
        velocity_1h=req.velocity_1h,
        failed_attempts_24h=req.failed_attempts_24h,
        new_device=req.new_device,
        payment_method=req.payment_method,
    )
