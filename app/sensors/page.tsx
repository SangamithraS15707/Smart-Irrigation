"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import { useToast } from "../../components/PreferencesProvider";
import { apiRequest, clearToken, getToken, type Farmer, type Field, type SensorReading } from "../../lib/api";

export default function SensorsPage() {
  const router = useRouter();
  const notify = useToast();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [fieldId, setFieldId] = useState("");
  const [sensorId, setSensorId] = useState("");
  const [moisture, setMoisture] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    let active = true;
    Promise.all([
      apiRequest<Farmer>("/auth/me"),
      apiRequest<Field[]>("/fields"),
      apiRequest<SensorReading[]>("/sensors/readings"),
    ])
      .then(([profile, savedFields, savedReadings]) => {
        if (!active) return;
        setFarmer(profile);
        setFields(savedFields);
        setReadings(savedReadings);
        if (savedFields[0]) {
          setFieldId(String(savedFields[0].id));
          setSensorId(savedFields[0].sensor_id ?? "");
        }
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load sensor data.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!moisture) {
      setError("Choose a soil moisture level before saving.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const reading = await apiRequest<SensorReading>("/sensors/readings", {
        method: "POST",
        body: JSON.stringify({ field_id: Number(fieldId), sensor_id: sensorId, moisture_percent: Number(moisture) }),
      });
      setReadings((current) => [reading, ...current]);
      setSensorId("");
      setMoisture("");
      notify("Sensor reading saved.");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "Unable to save sensor reading.", "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading sensor data..." /></main>;

  return (
    <AppShell title="Sensors" eyebrow="Live monitoring" farmerName={farmer?.name}>
      <div className="welcome-row"><div><p>Soil readings</p><h2>Record sensor data.</h2></div></div>
      <div className="dashboard-grid">
        <section className="content-panel">
          <div className="section-heading"><div><h2>Add reading</h2><p>Record actual soil moisture</p></div></div>
          {fields.length === 0 ? (
            <div className="empty-panel">Register a field before adding sensor readings.</div>
          ) : (
            <form onSubmit={submit} className="grid gap-4">
              <label className="text-xs font-bold text-[#687068]">Field
                <select className="mt-2 block w-full" value={fieldId} onChange={(event) => {
                  const selectedField = fields.find((field) => field.id === Number(event.target.value));
                  setFieldId(event.target.value);
                  setSensorId(selectedField?.sensor_id ?? "");
                }} required>
                  {fields.map((field) => <option key={field.id} value={field.id}>{field.field_name}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-[#687068]">Sensor ID
                <input className="mt-2 block w-full" value={sensorId} onChange={(event) => setSensorId(event.target.value)} required maxLength={100} readOnly={Boolean(fields.find((field) => field.id === Number(fieldId))?.sensor_id)} placeholder="Enter registered sensor ID" />
              </label>
              <label className={`moisture-slider-label${!moisture || Number(moisture) < 25 ? " moisture-slider-label--dry" : Number(moisture) < 40 ? " moisture-slider-label--watch" : " moisture-slider-label--healthy"}`}>
                <span>Soil moisture</span>
                <strong className="moisture-slider-value">{moisture ? `${Number(moisture).toFixed(1)}%` : "Choose a level"}</strong>
                <input type="range" min="0" max="100" step="0.1" className="moisture-slider" value={moisture || "0"} onChange={(event) => setMoisture(event.target.value)} aria-label="Soil moisture percent" required />
                <span className="moisture-slider-scale"><span>Dry</span><span>Moist</span><span>Wet</span></span>
              </label>
              {error && <p role="alert" className="text-sm text-[#9a5547]">{error}</p>}
              <button type="submit" className="primary-button w-fit" disabled={saving}>{saving ? "Saving..." : "Save reading"}</button>
            </form>
          )}
        </section>
        <section className="content-panel">
          <div className="section-heading"><div><h2>Recent readings</h2><p>Latest observations</p></div></div>
          {readings.length === 0 ? (
            <div className="empty-panel">No sensor readings recorded.</div>
          ) : (
            <div className="schedule-list">
              {readings.slice(0, 12).map((reading, index) => (
                <motion.div
                  className="schedule-item"
                  key={reading.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.035, type: "spring", stiffness: 280, damping: 26 }}
                >
                  <span className="schedule-item__time">{new Date(reading.recorded_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                  <div className="schedule-item__copy"><strong>{fields.find((field) => field.id === reading.field_id)?.field_name || `Field ${reading.field_id}`}</strong><span>{reading.sensor_id}</span></div>
                  <span className="status-pill">{reading.moisture_percent}%</span>
                </motion.div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
