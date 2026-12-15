# Irrigation prediction dataset

`irrigation_prediction.csv` is the 10,000-row `irrigation_prediction.csv`
dataset from [PeterMetero/Irrigation-Water](https://github.com/PeterMetero/Irrigation-Water),
originally listed on Kaggle as the Irrigation Water Requirement Prediction
Dataset. The GitHub mirror identifies the dataset under the MIT License;
see [LICENSE](./LICENSE).

The target is the categorical `Irrigation_Need` label (`Low`, `Medium`, or
`High`), not a measured irrigation volume. The app model uses soil moisture,
temperature, humidity, crop, and growth stage because those are available in
the current field, sensor, and weather records. The dataset's rainfall field
is intentionally excluded: its scale is not compatible with the app's current
weather reading. Dataset provenance does not establish that the rows are
measured farm observations, so treat predictions and model scores as a
prototype, not validated agronomic advice.
