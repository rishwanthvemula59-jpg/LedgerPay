from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split


@dataclass
class ModelBenchmark:
    name: str
    precision: float
    recall: float
    f1_score: float
    pr_auc: float
    false_positive_rate: float


class SyntheticRiskEnsemble:
    """
    Experimental risk scoring ensemble trained strictly on deterministic synthetic transactions.
    Advisory only: outputs signals and probabilities; never authorizes payments or moves funds.
    """

    def __init__(self, seed: int = 20261207) -> None:
        self.seed = seed
        self.iso_forest: IsolationForest
        self.log_reg: LogisticRegression
        self.rf: RandomForestClassifier
        self.benchmarks: List[ModelBenchmark] = []
        self._train_and_evaluate()

    def _generate_synthetic_dataset(self, n_samples: int = 2000):
        rng = np.random.default_rng(self.seed)
        amount_log = rng.normal(loc=11.0, scale=1.4, size=n_samples)
        velocity_1h = rng.poisson(lam=1.6, size=n_samples)
        failed_24h = rng.poisson(lam=0.35, size=n_samples)
        new_device = rng.binomial(n=1, p=0.14, size=n_samples)
        is_card = rng.binomial(n=1, p=0.4, size=n_samples)

        # Synthetic fraud signal ground-truth generation
        logit = (
            -4.1
            + 0.75 * np.maximum(0.0, amount_log - 12.2)
            + 0.65 * np.maximum(0, velocity_1h - 3)
            + 0.95 * failed_24h
            + 1.85 * new_device
            + 0.25 * is_card
        )
        probs = 1.0 / (1.0 + np.exp(-logit))
        y = (rng.random(n_samples) < probs).astype(int)

        X = np.column_stack([amount_log, velocity_1h, failed_24h, new_device, is_card])
        return X, y

    def _compute_metrics(self, name: str, y_true: np.ndarray, y_prob: np.ndarray, threshold: float = 0.5) -> ModelBenchmark:
        y_pred = (y_prob >= threshold).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
        fpr = float(fp / max(1, fp + tn))
        return ModelBenchmark(
            name=name,
            precision=round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
            recall=round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
            f1_score=round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
            pr_auc=round(float(average_precision_score(y_true, y_prob)), 4),
            false_positive_rate=round(fpr, 4),
        )

    def _train_and_evaluate(self) -> None:
        X, y = self._generate_synthetic_dataset(2000)
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.25, random_state=self.seed, stratify=y
        )

        # 1. Isolation Forest (unsupervised anomaly score mapped to [0, 1])
        self.iso_forest = IsolationForest(contamination=0.12, random_state=self.seed)
        self.iso_forest.fit(X_train[y_train == 0])
        raw_scores = -self.iso_forest.score_samples(X_test)
        iso_prob = np.clip((raw_scores - raw_scores.min()) / max(1e-6, raw_scores.max() - raw_scores.min()), 0.0, 1.0)

        # 2. Logistic Regression
        self.log_reg = LogisticRegression(max_iter=500, random_state=self.seed)
        self.log_reg.fit(X_train, y_train)
        lr_prob = self.log_reg.predict_proba(X_test)[:, 1]

        # 3. Random Forest
        self.rf = RandomForestClassifier(n_estimators=80, max_depth=6, random_state=self.seed)
        self.rf.fit(X_train, y_train)
        rf_prob = self.rf.predict_proba(X_test)[:, 1]

        self.benchmarks = [
            self._compute_metrics("Isolation Forest (Unsupervised)", y_test, iso_prob, threshold=0.55),
            self._compute_metrics("Logistic Regression (L2)", y_test, lr_prob, threshold=0.5),
            self._compute_metrics("Random Forest Classifier", y_test, rf_prob, threshold=0.5),
        ]

    def score_transaction(
        self,
        amount_minor: int,
        velocity_1h: int,
        failed_attempts_24h: int,
        new_device: bool,
        payment_method: str,
    ) -> Dict[str, object]:
        amount_log = float(np.log1p(max(1, amount_minor)))
        is_card = 1 if "card" in payment_method else 0
        features = np.array([[amount_log, velocity_1h, failed_attempts_24h, int(new_device), is_card]], dtype=float)

        iso_raw = float(-self.iso_forest.score_samples(features)[0])
        iso_prob = float(np.clip((iso_raw - 0.35) / 0.45, 0.01, 0.99))
        lr_prob = float(self.log_reg.predict_proba(features)[0, 1])
        rf_prob = float(self.rf.predict_proba(features)[0, 1])

        composite = round(min(99.0, max(1.0, (0.25 * iso_prob + 0.35 * lr_prob + 0.40 * rf_prob) * 100.0)), 2)

        reasons: List[str] = []
        if amount_minor >= 5_000_000:
            reasons.append(f"High transaction ticket ({amount_minor} minor units)")
        if velocity_1h >= 4:
            reasons.append(f"Elevated 1h velocity ({velocity_1h} recent attempts)")
        if failed_attempts_24h >= 2:
            reasons.append(f"Repeated failures in 24h ({failed_attempts_24h})")
        if new_device:
            reasons.append("New unrecognized device/session signal")
        if not reasons:
            reasons.append("Signals within baseline synthetic operating range")

        return {
            "isolation_forest": round(iso_prob, 4),
            "logistic_regression": round(lr_prob, 4),
            "random_forest": round(rf_prob, 4),
            "composite_score": composite,
            "explanation": "; ".join(reasons) + ".",
            "dataset_label": "synthetic_experimental",
        }
