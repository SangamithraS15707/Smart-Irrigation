"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import AppShell from "../../../components/AppShell";
import Loader from "../../../components/Loader";
import MoistureChart from "../../../components/MoistureChart";
import {
  apiRequest,
  clearToken,
  downloadApiFile,
  getToken,
  type Farmer,
  type Field,
  type IrrigationRecord,
  type IrrigationRecommendation,
  type SensorReading,
  type Weather,
  type IrrigationAlertEvent,
} from "../../../lib/api";

export default function FieldDetailsPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const fieldId = Number(params.id);
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [field, setField] = useState<Field | null>(null);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [irrigations, setIrrigations] = useState<IrrigationRecord[]>([]);
  const [irrigationVolume, setIrrigationVolume] = useState("");
  const [irrigationNotes, setIrrigationNotes] = useState("");
  const [savingIrrigation, setSavingIrrigation] = useState(false);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [recommendation, setRecommendation] = useState<IrrigationRecommendation | null>(null);
  const [alerts, setAlerts] = useState<IrrigationAlertEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [evaluatedAt, setEvaluatedAt] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    let active = true;
    async function load() {
      try {
        const [profile, fields, savedReadings, irrigationRecords, alertHistory] = await Promise.all([
          apiRequest<Farmer>("/auth/me"),
          apiRequest<Field[]>("/fields"),
          apiRequest<SensorReading[]>(`/sensors/readings?field_id=${fieldId}&limit=100`),
          apiRequest<IrrigationRecord[]>(`/irrigations?field_id=${fieldId}&limit=100`),
          apiRequest<IrrigationAlertEvent[]>("/alerts/history"),
        ]);
        const selected = fields.find((item) => item.id === fieldId);
        if (!active) return;
        setFarmer(profile);
        setField(selected || null);
        setReadings(savedReadings);
        setIrrigations(irrigationRecords);
        setEvaluatedAt(Date.now());
        setAlerts(alertHistory.filter((alert) => alert.field_id === fieldId));
        if (selected) {
          const [weatherResult, recommendationResult] = await Promise.allSettled([
            apiRequest<Weather>(`/fields/${fieldId}/weather`),
            apiRequest<IrrigationRecommendation>(`/fields/${fieldId}/irrigation-recommendation`),
          ]);
          if (!active) return;
          if (weatherResult.status === "fulfilled") setWeather(weatherResult.value);
          if (recommendationResult.status === "fulfilled") setRecommendation(recommendationResult.value);
        } else {
          setError("Field not found.");
        }
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load field details.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router, fieldId]);

  async function saveIrrigation(event: FormEvent) {
    event.preventDefault();
    if (!field || !irrigationVolume) return;
    setSavingIrrigation(true);
    setError("");
    try {
      const saved = await apiRequest<IrrigationRecord>(`/fields/${field.id}/irrigations`, {
        method: "POST",
        body: JSON.stringify({
          volume_liters: Number(irrigationVolume),
          notes: irrigationNotes,
        }),
      });
      setIrrigations((current) => [saved, ...current]);
      setEvaluatedAt(Date.now());
      setIrrigationVolume("");
      setIrrigationNotes("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save irrigation history.");
    } finally {
      setSavingIrrigation(false);
    }
  }

  async function downloadReport() {
    if (!field) return;
    try {
      await downloadApiFile(`/fields/${field.id}/report.csv`, `${field.field_name}-report.csv`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to download the field report.");
    }
  }

  function printReport() {
    if (!field) return;
    const reportWindow = window.open("", "_blank");
    if (!reportWindow) {
      setError("Allow pop-ups to print or save the field report as a PDF.");
      return;
    }
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;",
    })[character] || character);
    const readingRows = chartReadings.map((reading) => `
      <tr><td>Sensor reading</td><td>${escapeHtml(new Date(reading.recorded_at).toLocaleString())}</td>
      <td>${escapeHtml(reading.sensor_id)}</td><td>${reading.moisture_percent}%</td><td>—</td></tr>
    `).join("");
    const irrigationRows = irrigations.map((record) => `
      <tr><td>Irrigation</td><td>${escapeHtml(new Date(record.recorded_at).toLocaleString())}</td>
      <td>—</td><td>—</td><td>${record.volume_liters.toLocaleString()} L · ${escapeHtml(record.notes || "")}</td></tr>
    `).join("");
    reportWindow.document.write(`<!doctype html><html><head><meta charset="utf-8">
      <title>${escapeHtml(field.field_name)} field report</title>
      <style>
        body{font:14px Arial,sans-serif;color:#173b2a;margin:36px}
        h1{margin-bottom:4px}p{color:#53645a;margin-top:0}
        table{width:100%;border-collapse:collapse;margin-top:18px}
        th,td{border:1px solid #d5dfd7;padding:8px;text-align:left}
        th{background:#edf4ee}@media print{body{margin:18mm}}
      </style></head><body>
      <h1>${escapeHtml(field.field_name)}</h1>
      <p>${escapeHtml(field.location)} · ${escapeHtml(field.crop)} · ${field.area_acres} acres · ${escapeHtml(field.growth_stage)}</p>
      <p>Generated ${escapeHtml(new Date().toLocaleString())} · Irrigation recorded in last 7 days: ${weeklyIrrigationLiters.toLocaleString()} L</p>
      <table><thead><tr><th>Record</th><th>Time</th><th>Sensor</th><th>Moisture</th><th>Water / notes</th></tr></thead>
      <tbody>${readingRows}${irrigationRows || "<tr><td colspan='5'>No irrigation records</td></tr>"}</tbody></table>
      </body></html>`);
    reportWindow.document.close();
    reportWindow.focus();
    reportWindow.print();
  }

  const chartReadings = [...readings].sort(
    (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime(),
  );
  const weeklyIrrigationLiters = evaluatedAt === null
    ? 0
    : irrigations
      .filter((record) => evaluatedAt - new Date(record.recorded_at).getTime() <= 7 * 24 * 60 * 60 * 1000)
      .reduce((total, record) => total + record.volume_liters, 0);
  const sensorIsStale = Boolean(field?.sensor_id)
    && evaluatedAt !== null
    && (!readings[0]
      || evaluatedAt - new Date(readings[0].recorded_at).getTime() > 24 * 60 * 60 * 1000);

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading field details..." /></main>;

  return (
    <AppShell title={field?.field_name || "Field details"} eyebrow="Field details" farmerName={farmer?.name} hasAlerts={alerts.length > 0}>
      {error && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">{error}</div>}
      {field && (
        <>
          <div className="welcome-row">
            <div><p>{field.location}</p><h2>{field.field_name}</h2></div>
            <span className="status-pill">Registered</span>
          </div>
          {sensorIsStale && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">
            {readings[0]
              ? "No sensor data has arrived in over 24 hours. Check the sensor connection."
              : "No readings have arrived from the registered sensor yet."}
          </div>}
          <div className="metrics-grid">
            <article className="metric-card"><div className="metric-card__top"><span>Crop</span></div><strong style={{ fontSize: 18 }}>{field.crop}</strong><small>{field.growth_stage}</small></article>
            <article className="metric-card"><div className="metric-card__top"><span>Area</span></div><strong>{field.area_acres}</strong><small>Acres</small></article>
            <article className="metric-card"><div className="metric-card__top"><span>Latest moisture</span></div><strong>{readings[0]?.moisture_percent.toFixed(1) ?? "—"}{readings[0] ? "%" : ""}</strong><small>{readings[0] ? new Date(readings[0].recorded_at).toLocaleString() : "No readings"}</small></article>
            <article className="metric-card"><div className="metric-card__top"><span>GPS</span></div><strong style={{ fontSize: 18 }}>{field.latitude === null ? "—" : `${field.latitude.toFixed(3)}, ${field.longitude?.toFixed(3)}`}</strong><small>{field.latitude === null ? "Not provided" : "Coordinates"}</small></article>
          </div>
          <div className="dashboard-grid">
            <section className="content-panel">
              <div className="section-heading"><div><h2>Moisture history</h2><p>Recorded sensor readings</p></div></div>
              {chartReadings.length === 0
                ? <div className="empty-panel">No sensor readings are available for this field.</div>
                : <MoistureChart readings={chartReadings} fields={[field]} />}
            </section>
            <aside>
              <section className="content-panel">
                <div className="section-heading"><div><h2>Weather</h2><p>{weather?.location || field.location}</p></div></div>
                {weather ? (
                  <div className="weather-card">
                    {weather.is_stale && <p role="status" className="mb-3 text-sm text-[#9a5547]">Showing cached weather because the provider is rate-limited.</p>}
                    <div className="weather-card__now"><div className="weather-card__temp">{weather.temperature_c.toFixed(0)}<sup>°C</sup></div></div>
                    <div className="weather-card__details"><div><span>Humidity</span><strong>{weather.humidity_percent}%</strong></div><div><span>Current rain</span><strong>{weather.precipitation_mm} mm</strong></div><div><span>Next 24h rain</span><strong>{weather.forecast_rainfall_mm.toFixed(1)} mm</strong></div><div><span>Wind</span><strong>{weather.wind_speed_kmh} km/h</strong></div></div>
                  </div>
                ) : <div className="empty-panel">Weather is unavailable.</div>}
              </section>
              <section className="content-panel mt-[18px]">
                <div className="section-heading"><div><h2>Irrigation guidance</h2><p>Prototype ML output</p></div></div>
                {recommendation ? (
                  <div className="recommendation-card">
                    <div className="recommendation-card__top"><h3>{recommendation.irrigation_need} need</h3><strong>{recommendation.model_score_percent.toFixed(1)}%</strong></div>
                    <p>{recommendation.suggested_action}</p>
                    {recommendation.warnings.some((warning) => warning.includes("cached weather")) && (
                      <p role="status" className="mt-2 text-sm text-[#9a5547]">
                        This recommendation uses cached weather data.
                      </p>
                    )}
                  </div>
                ) : <div className="empty-panel">A recommendation is unavailable.</div>}
              </section>
            </aside>
          </div>
          <section className="content-panel mt-[18px]">
            <div className="section-heading"><div><h2>Field alerts</h2><p>Recent alert history</p></div></div>
            {alerts.length === 0 ? <div className="empty-panel">No alerts have been generated for this field.</div> : (
              <div className="schedule-list">{alerts.map((alert) => (
                <div className="schedule-item" key={alert.id}><span className="schedule-item__time">{new Date(alert.created_at).toLocaleDateString()}</span><div className="schedule-item__copy"><strong>{alert.trigger_reasons[0] || "Irrigation condition detected"}</strong><span>{alert.soil_moisture_percent}% moisture</span></div><span className="status-pill">{alert.irrigation_need}</span></div>
              ))}</div>
            )}
          </section>
          <section className="content-panel mt-[18px]">
            <div className="section-heading">
              <div><h2>Irrigation history</h2><p>{weeklyIrrigationLiters.toLocaleString()} L recorded in the last 7 days</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="secondary-button" onClick={() => void downloadReport()}>Download CSV</button>
                <button type="button" className="secondary-button" onClick={printReport}>Print / save PDF</button>
              </div>
            </div>
            <form onSubmit={saveIrrigation} className="toolbar">
              <label className="field-form__field">Water applied (liters)
                <input type="number" min="0.1" step="0.1" value={irrigationVolume} onChange={(event) => setIrrigationVolume(event.target.value)} required />
              </label>
              <label className="field-form__field">Notes <span className="field-form__unit">(optional)</span>
                <input maxLength={500} value={irrigationNotes} onChange={(event) => setIrrigationNotes(event.target.value)} placeholder="Method or observations" />
              </label>
              <button type="submit" className="primary-button" disabled={savingIrrigation}>{savingIrrigation ? "Saving..." : "Record irrigation"}</button>
            </form>
            {irrigations.length === 0 ? (
              <div className="empty-panel">No irrigation records yet. Log water applied to improve future recommendations.</div>
            ) : (
              <div className="schedule-list">
                {irrigations.slice(0, 20).map((record) => (
                  <div className="schedule-item" key={record.id}>
                    <span className="schedule-item__time">{new Date(record.recorded_at).toLocaleString()}</span>
                    <div className="schedule-item__copy"><strong>{record.volume_liters.toLocaleString()} L</strong><span>{record.notes || "Irrigation applied"}</span></div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
