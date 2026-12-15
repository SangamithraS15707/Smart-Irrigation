import csv
import math
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

try:
    import torch
    from torch import nn
except ImportError:
    torch = None
    nn = None


BACKEND_DIR = Path(__file__).resolve().parent
DATASET_PATH = BACKEND_DIR / "data" / "irrigation_prediction.csv"
MODEL_PATH = BACKEND_DIR / "models" / "irrigation_need_model.joblib"
DATASET_SOURCE = (
    "https://github.com/PeterMetero/Irrigation-Water/"
    "blob/main/data/irrigation_prediction.csv"
)

NUMERIC_FEATURES = (
    "Soil_Moisture",
    "Temperature_C",
    "Humidity",
    "Rainfall_mm",
    "Previous_Irrigation_mm",
)
CATEGORICAL_FEATURES = ("Crop_Type", "Crop_Growth_Stage")
FEATURE_COLUMNS = NUMERIC_FEATURES + CATEGORICAL_FEATURES
TARGET_COLUMN = "Irrigation_Need"
LABELS = ("Low", "Medium", "High")


class UnsupportedFeatureError(ValueError):
    pass


CROP_NAMES = {
    "cotton": "Cotton",
    "maize": "Maize",
    "corn": "Maize",
    "potato": "Potato",
    "rice": "Rice",
    "sugarcane": "Sugarcane",
    "wheat": "Wheat",
}
GROWTH_STAGES = {
    "flowering": "Flowering",
    "fruiting": "Flowering",
    "germination": "Sowing",
    "harvest": "Harvest",
    "maturity": "Harvest",
    "mature": "Harvest",
    "reproductive": "Flowering",
    "seedling": "Sowing",
    "sowing": "Sowing",
    "planting": "Sowing",
    "vegetative": "Vegetative",
    "growing": "Vegetative",
}


def _read_dataset(
    dataset_path: Path = DATASET_PATH,
) -> tuple[list[list[float | str]], list[str]]:
    with dataset_path.open(newline="", encoding="utf-8-sig") as source:
        reader = csv.DictReader(source)
        if reader.fieldnames is None:
            raise ValueError("The irrigation dataset has no header row")

        required_columns = set(FEATURE_COLUMNS) | {TARGET_COLUMN}
        missing_columns = required_columns.difference(reader.fieldnames)
        if missing_columns:
            raise ValueError(
                "The irrigation dataset is missing required columns: "
                + ", ".join(sorted(missing_columns))
            )

        features: list[list[float | str]] = []
        labels: list[str] = []
        for line_number, row in enumerate(reader, start=2):
            try:
                numeric_values = [float(row[column]) for column in NUMERIC_FEATURES]
            except (TypeError, ValueError) as error:
                raise ValueError(
                    f"Invalid numeric feature on dataset line {line_number}"
                ) from error
            if not all(math.isfinite(value) for value in numeric_values):
                raise ValueError(
                    f"Non-finite numeric feature on dataset line {line_number}"
                )

            crop = (row["Crop_Type"] or "").strip()
            growth_stage = (row["Crop_Growth_Stage"] or "").strip()
            label = (row[TARGET_COLUMN] or "").strip().title()
            if not crop or not growth_stage or label not in LABELS:
                raise ValueError(f"Invalid category on dataset line {line_number}")

            features.append([*numeric_values, crop, growth_stage])
            labels.append(label)

    if len(features) < 30:
        raise ValueError("At least 30 valid irrigation dataset rows are required")
    if set(labels) != set(LABELS):
        raise ValueError("The dataset must contain Low, Medium, and High labels")
    return features, labels


def _pipeline(classifier: Any) -> Pipeline:
    preprocessing = ColumnTransformer(
        transformers=[
            ("numeric", "passthrough", list(range(len(NUMERIC_FEATURES)))),
            (
                "categorical",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                [len(NUMERIC_FEATURES), len(NUMERIC_FEATURES) + 1],
            ),
        ],
        sparse_threshold=0,
    )
    return Pipeline(
        [
            ("preprocessing", preprocessing),
            ("classifier", classifier),
        ]
    )


def _evaluate_lstm(
    train_features: list[list[float | str]],
    test_features: list[list[float | str]],
    train_labels: list[str],
    test_labels: list[str],
) -> dict[str, float] | None:
    if torch is None or nn is None:
        return None

    numeric_scaler = StandardScaler()
    train_numeric = numeric_scaler.fit_transform(
        [[float(value) for value in row[: len(NUMERIC_FEATURES)]]
         for row in train_features]
    )
    test_numeric = numeric_scaler.transform(
        [[float(value) for value in row[: len(NUMERIC_FEATURES)]]
         for row in test_features]
    )
    encoder = OneHotEncoder(handle_unknown="ignore", sparse_output=False)
    train_categories = encoder.fit_transform(
        [row[len(NUMERIC_FEATURES):] for row in train_features]
    )
    test_categories = encoder.transform(
        [row[len(NUMERIC_FEATURES):] for row in test_features]
    )
    train_x = np.concatenate([train_numeric, train_categories], axis=1)
    test_x = np.concatenate([test_numeric, test_categories], axis=1)

    class_names = sorted(set(train_labels))
    class_index = {name: index for index, name in enumerate(class_names)}
    train_y = np.array([class_index[name] for name in train_labels], dtype=np.int64)

    class LstmClassifier(nn.Module):
        def __init__(self, input_size: int, output_size: int) -> None:
            super().__init__()
            self.lstm = nn.LSTM(input_size, 16, batch_first=True)
            self.output = nn.Linear(16, output_size)

        def forward(self, values: Any) -> Any:
            sequence_output, _ = self.lstm(values)
            return self.output(sequence_output[:, -1, :])

    model = LstmClassifier(train_x.shape[1], len(class_names))
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
    loss_function = nn.CrossEntropyLoss()
    x_tensor = torch.tensor(
        train_x[:, np.newaxis, :],
        dtype=torch.float32,
    )
    y_tensor = torch.tensor(train_y, dtype=torch.long)

    model.train()
    for _ in range(8):
        optimizer.zero_grad()
        loss = loss_function(model(x_tensor), y_tensor)
        loss.backward()
        optimizer.step()

    model.eval()
    with torch.no_grad():
        predictions = model(
            torch.tensor(test_x[:, np.newaxis, :], dtype=torch.float32)
        ).argmax(dim=1).numpy()
    decoded = [class_names[index] for index in predictions]
    return {
        "accuracy_percent": round(float(accuracy_score(test_labels, decoded) * 100), 2),
        "macro_f1_percent": round(float(f1_score(test_labels, decoded, average="macro") * 100), 2),
    }


def train_and_save_model(
    dataset_path: Path = DATASET_PATH,
    model_path: Path = MODEL_PATH,
) -> dict[str, Any]:
    features, labels = _read_dataset(dataset_path)
    train_features, test_features, train_labels, test_labels = train_test_split(
        features,
        labels,
        test_size=0.2,
        random_state=42,
        stratify=labels,
    )

    candidates = {
        "Random Forest": RandomForestClassifier(
            n_estimators=80,
            max_depth=10,
            min_samples_leaf=5,
            class_weight="balanced",
            random_state=42,
            n_jobs=-1,
        ),
        "Gradient Boosting": GradientBoostingClassifier(
            n_estimators=120,
            learning_rate=0.05,
            max_depth=2,
            random_state=42,
        ),
    }

    evaluations: dict[str, dict[str, float]] = {}
    best_name = ""
    best_macro_f1 = -1.0
    best_model: Pipeline | None = None
    for name, classifier in candidates.items():
        candidate = _pipeline(classifier)
        candidate.fit(train_features, train_labels)
        predictions = candidate.predict(test_features)
        metrics = {
            "accuracy_percent": round(
                float(accuracy_score(test_labels, predictions) * 100), 2
            ),
            "macro_f1_percent": round(
                float(f1_score(test_labels, predictions, average="macro") * 100), 2
            ),
        }
        evaluations[name] = metrics
        if metrics["macro_f1_percent"] > best_macro_f1:
            best_name = name
            best_macro_f1 = metrics["macro_f1_percent"]
            best_model = candidate

    lstm_metrics = _evaluate_lstm(
        train_features,
        test_features,
        train_labels,
        test_labels,
    )
    if lstm_metrics is not None:
        evaluations["LSTM"] = lstm_metrics

    if best_model is None:
        raise RuntimeError("No irrigation model could be trained")

    best_model.fit(features, labels)
    ranges = {
        column: (
            min(float(row[index]) for row in features),
            max(float(row[index]) for row in features),
        )
        for index, column in enumerate(NUMERIC_FEATURES)
    }
    bundle = {
        "model": best_model,
        "model_name": best_name,
        "dataset_rows": len(features),
        "dataset_source": DATASET_SOURCE,
        "evaluations": evaluations,
        "feature_ranges": ranges,
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, model_path)

    registry_path = BACKEND_DIR / "models" / "model_registry.json"
    registry_path.write_text(
        json.dumps(
            {
                "model_name": best_name,
                "dataset_rows": len(features),
                "evaluations": evaluations,
                "artifact": str(model_path),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    try:
        import importlib

        mlflow = importlib.import_module("mlflow")

        mlflow.set_tracking_uri(str(BACKEND_DIR / "mlruns"))
        mlflow.set_experiment("smart-irrigation")
        with mlflow.start_run(run_name=best_name):
            mlflow.log_params({"model": best_name, "dataset_rows": len(features)})
            for name, metrics in evaluations.items():
                for metric_name, value in metrics.items():
                    mlflow.log_metric(f"{name}_{metric_name}", value)
            mlflow.log_artifact(str(model_path))
    except ImportError:
        pass

    _load_model_bundle.cache_clear()
    return bundle


@lru_cache(maxsize=1)
def _load_model_bundle() -> dict[str, Any]:
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(
            "The irrigation model is not trained. Run "
            "`python train_irrigation_model.py` from the backend directory."
        )
    bundle = joblib.load(MODEL_PATH)
    if not isinstance(bundle, dict) or "model" not in bundle:
        raise ValueError("The saved irrigation model file is invalid")
    return bundle


def _canonical_category(value: str, categories: dict[str, str], label: str) -> str:
    canonical = categories.get(value.strip().lower())
    if canonical is None:
        supported = ", ".join(sorted(set(categories.values())))
        raise UnsupportedFeatureError(
            f"Unsupported {label}. Supported values: {supported}"
        )
    return canonical


def predict_irrigation_need(
    *,
    soil_moisture: float,
    temperature_c: float,
    humidity_percent: float,
    rainfall_mm: float = 0.0,
    previous_irrigation_mm: float = 0.0,
    crop: str,
    growth_stage: str,
) -> dict[str, Any]:
    bundle = _load_model_bundle()
    crop_name = _canonical_category(crop, CROP_NAMES, "crop")
    stage_name = _canonical_category(growth_stage, GROWTH_STAGES, "growth stage")
    numeric_values = {
        "Soil_Moisture": soil_moisture,
        "Temperature_C": temperature_c,
        "Humidity": humidity_percent,
        "Rainfall_mm": rainfall_mm,
        "Previous_Irrigation_mm": previous_irrigation_mm,
    }
    for name, value in numeric_values.items():
        if not math.isfinite(value):
            raise ValueError(f"{name} must be a finite number")

    features = [[
        soil_moisture,
        temperature_c,
        humidity_percent,
        rainfall_mm,
        previous_irrigation_mm,
        crop_name,
        stage_name,
    ]]
    model = bundle["model"]
    label = str(model.predict(features)[0])
    probabilities = model.predict_proba(features)[0]
    predicted_index = list(model.classes_).index(label)
    score_percent = round(float(probabilities[predicted_index]) * 100, 1)

    warnings = [
        f"{name} is outside the training data range "
        f"({bounds[0]:g}–{bounds[1]:g})"
        for name, value in numeric_values.items()
        if not (
            name in ("Rainfall_mm", "Previous_Irrigation_mm") and value == 0
        )
        and (
            (bounds := bundle["feature_ranges"][name])[0] > value
            or value > bounds[1]
        )
    ]

    return {
        "irrigation_need": label,
        "model_score_percent": score_percent,
        "model_name": bundle["model_name"],
        "dataset_rows": bundle["dataset_rows"],
        "dataset_source": bundle["dataset_source"],
        "evaluations": bundle["evaluations"],
        "warnings": warnings,
    }


def optimize_irrigation_schedule(
    *,
    irrigation_need: str,
    confidence_percent: float,
    soil_moisture: float,
    area_acres: float,
    rainfall_mm: float,
    previous_irrigation_mm: float,
) -> dict[str, Any]:
    base_volume = {
        "Low": 8.0,
        "Medium": 16.0,
        "High": 25.0,
    }[irrigation_need]
    moisture_adjustment = max(-0.12, min(0.20, (35.0 - soil_moisture) / 100.0))
    rainfall_adjustment = max(0.0, min(0.45, rainfall_mm / 100.0))
    confidence_adjustment = max(0.8, min(1.1, confidence_percent / 100.0))
    liters_per_acre = base_volume * 3785.41
    liters_per_acre *= 1.0 + moisture_adjustment - rainfall_adjustment
    recent_irrigation_adjustment = max(
        0.0,
        min(0.35, previous_irrigation_mm / 40.0),
    )
    liters_per_acre *= 1.0 - recent_irrigation_adjustment
    liters_per_acre *= confidence_adjustment
    liters_per_acre = max(0.0, liters_per_acre)
    total_liters = liters_per_acre * area_acres

    if irrigation_need == "Low" or rainfall_mm >= 15.0:
        slots = [{
            "date": "Today",
            "time": "Recheck before irrigating",
            "duration_minutes": 0,
            "volume_liters": 0,
            "reason": "Rain or sufficient soil moisture reduces the immediate irrigation need.",
        }]
    else:
        start_hour = 5 if irrigation_need == "High" else 6
        slots = [{
            "date": "Today",
            "time": f"{start_hour:02d}:00-{start_hour + 1:02d}:00",
            "duration_minutes": 45 if irrigation_need == "High" else 30,
            "volume_liters": round(total_liters),
            "reason": (
                "Apply the optimized volume in the coolest low-evaporation window "
                f"after a {soil_moisture:.1f}% moisture reading."
            ),
        }]

    return {
        "recommended_volume_liters": round(total_liters),
        "liters_per_acre": round(liters_per_acre),
        "previous_irrigation_mm": previous_irrigation_mm,
        "forecast_rainfall_mm": rainfall_mm,
        "slots": slots,
    }
