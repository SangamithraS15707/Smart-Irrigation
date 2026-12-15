# Irrigation model evaluation

## Current artifact

The current saved artifact is a Random Forest classifier trained on 10,000
rows from the public irrigation-need dataset shipped under
`smart-irrigation-backend/data/`. The target labels are `Low`, `Medium`, and
`High`; the dataset does **not** contain measured water-volume targets.

The training script uses a stratified 80/20 holdout split with random seed 42.
The following values are the recorded holdout metrics in the model registry:

| Candidate | Accuracy | Macro F1 |
|---|---:|---:|
| Random Forest | 82.40% | 73.83% |
| Gradient Boosting | 85.30% | 71.52% |

The current selection criterion is highest macro F1, so Random Forest is
selected despite Gradient Boosting having higher accuracy. Metrics are
reproducible only when the dataset and package versions match the training
environment.

## Feature and serving behavior

Model inputs are soil moisture, temperature, humidity, rainfall, previous
irrigation, crop type, and normalized growth stage. Unknown crop/stage values
are rejected; numerical values outside training ranges are returned as
warnings.

The inference API uses the latest field reading, current temperature/humidity,
next-24-hour precipitation, and recent irrigation records. Historical
irrigation is converted from liters to millimeters over the field area. The
classifier predicts a category only; the rule-based optimizer estimates water
volume and a time slot. It reduces the estimate based on forecast rain and
recent water application.

An LSTM candidate exists only as an experimental evaluation path. It treats each
tabular row as a one-step sequence, is not the serving artifact, and is not
evidence of a multi-season sequence model.

## Tracking and retraining

`train_irrigation_model.py` writes the selected model bundle and JSON registry.
When MLflow is installed, training logs a local experiment and model artifact
under the backend directory. Rerun training explicitly after reviewing a new
dataset; this project does not automatically ingest seasons or retrain in
production.

## Limitations

- The public classification data is not verified as representative of local
  fields, Indian seasons, or the supported crop distribution.
- Holdout scores do not establish agronomic correctness, water savings, yield
  improvement, or safe autonomous irrigation.
- Rainfall and irrigation fields are proxies and require field validation.
- The volume optimizer is a transparent heuristic, not a learned regression
  model or calibrated crop-water-balance calculation.
- Recommendations require a recent sensor reading and live weather response;
  unavailable upstream data is reported rather than silently imputed.
