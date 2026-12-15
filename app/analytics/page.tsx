"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import MoistureChart from "../../components/MoistureChart";
import { apiRequest, clearToken, getToken, type Farmer, type Field, type SensorReading } from "../../lib/api";

export default function AnalyticsPage() {
  const router = useRouter();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [fieldId, setFieldId] = useState<number | "all">("all");
  const [loading, setLoading] = useState(true);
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
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load analytics.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  const filtered = useMemo(() => {
    const selected = fieldId === "all" ? readings : readings.filter((reading) => reading.field_id === fieldId);
    return [...selected].sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()).slice(-30);
  }, [readings, fieldId]);

  const statistics = filtered.length
    ? {
        min: Math.min(...filtered.map((reading) => reading.moisture_percent)),
        max: Math.max(...filtered.map((reading) => reading.moisture_percent)),
        average: filtered.reduce((sum, reading) => sum + reading.moisture_percent, 0) / filtered.length,
      }
    : null;

  const heatmap = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 14 }, (_, index) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (13 - index));
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      const dayReadings = filtered.filter((reading) => {
        const recorded = new Date(reading.recorded_at);
        return `${recorded.getFullYear()}-${recorded.getMonth()}-${recorded.getDate()}` === key;
      });
      const average = dayReadings.length
        ? dayReadings.reduce((sum, reading) => sum + reading.moisture_percent, 0) / dayReadings.length
        : null;
      return { date, count: dayReadings.length, average };
    });
  }, [filtered]);

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading analytics..." /></main>;

  return (
    <AppShell title="Analytics" eyebrow="Farm performance" farmerName={farmer?.name}>
      {error && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">{error}</div>}
      <div className="welcome-row">
        <div><p>Recorded sensor history</p><h2>Understand soil moisture.</h2></div>
        <select
          className="secondary-button"
          value={fieldId}
          onChange={(event) => setFieldId(event.target.value === "all" ? "all" : Number(event.target.value))}
        >
          <option value="all">All fields</option>
          {fields.map((field) => <option key={field.id} value={field.id}>{field.field_name}</option>)}
        </select>
      </div>
      <section className="content-panel">
        <div className="section-heading"><div><h2>Moisture history</h2><p>Most recent recorded readings</p></div></div>
        {filtered.length === 0 ? (
          <div className="empty-panel">No sensor readings are available.</div>
        ) : (
          <MoistureChart readings={filtered} fields={fields} compareFields={fieldId === "all"} />
        )}
      </section>
      {statistics && (
        <div className="analytics-stat-chips" aria-label="Moisture summary">
          <span className="chip">Minimum <strong>{statistics.min.toFixed(1)}%</strong></span>
          <span className="chip">Average <strong>{statistics.average.toFixed(1)}%</strong></span>
          <span className="chip">Maximum <strong>{statistics.max.toFixed(1)}%</strong></span>
        </div>
      )}
      <section className="content-panel mt-[18px]">
        <div className="section-heading"><div><h2>Reading rhythm</h2><p>Daily moisture coverage · 14 days</p></div></div>
        <div className="reading-heatmap" aria-label="Daily soil moisture heatmap">
          {heatmap.map((day) => {
            const level = day.average === null ? 0 : day.average < 25 ? 1 : day.average < 40 ? 2 : 3;
            return <span key={day.date.toISOString()} className={`reading-heatmap__day reading-heatmap__day--${level}`} title={`${day.date.toLocaleDateString()}: ${day.count ? `${day.average?.toFixed(1)}% average` : "no readings"}`} aria-label={`${day.date.toLocaleDateString()}, ${day.count ? `${day.average?.toFixed(1)} percent average` : "no readings"}`} />;
          })}
        </div>
      </section>
      <section className="content-panel mt-[18px]">
        <div className="section-heading"><div><h2>Reading log</h2><p>Actual sensor observations</p></div></div>
        {filtered.length === 0 ? (
          <div className="empty-panel">No readings to display.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="page-table">
              <thead><tr><th>Field</th><th>Sensor</th><th>Moisture</th><th>Recorded</th></tr></thead>
              <tbody>
                {[...filtered].reverse().map((reading) => (
                  <tr key={reading.id}>
                    <td>{fields.find((field) => field.id === reading.field_id)?.field_name || `Field ${reading.field_id}`}</td>
                    <td>{reading.sensor_id}</td>
                    <td>{reading.moisture_percent}%</td>
                    <td>{new Date(reading.recorded_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
