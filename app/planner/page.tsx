"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import { apiRequest, clearToken, getToken, type Farmer, type Field, type IrrigationRecommendation } from "../../lib/api";

export default function PlannerPage() {
  const router = useRouter();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [recommendations, setRecommendations] = useState<IrrigationRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    let active = true;
    async function load() {
      try {
        const [profile, savedFields] = await Promise.all([
          apiRequest<Farmer>("/auth/me"),
          apiRequest<Field[]>("/fields"),
        ]);
        if (!active) return;
        setFarmer(profile);
        setFields(savedFields);
        const results = await Promise.allSettled(savedFields.map((field) =>
          apiRequest<IrrigationRecommendation>(`/fields/${field.id}/irrigation-recommendation`),
        ));
        if (!active) return;
        setRecommendations(results
          .filter((result): result is PromiseFulfilledResult<IrrigationRecommendation> => result.status === "fulfilled")
          .map((result) => result.value));
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load the irrigation plan.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Building irrigation plan..." /></main>;

  return (
    <AppShell title="Irrigation planner" eyebrow="Schedule" farmerName={farmer?.name}>
      {error && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">{error}</div>}
      <div className="welcome-row">
        <div><p>Field schedule</p><h2>Plan the next watering.</h2></div>
      </div>
      {recommendations.length === 0 ? (
        <section className="content-panel"><div className="empty-panel">No irrigation schedule is available yet. Add sensor readings and weather data for a field.</div></section>
      ) : (
        <div className="dashboard-grid planner-grid">
          {recommendations.map((recommendation) => {
            const field = fields.find((item) => item.id === recommendation.field_id);
            return (
              <section className="content-panel" key={recommendation.field_id}>
                <div className="section-heading">
                  <div><h2>{field?.field_name || `Field ${recommendation.field_id}`}</h2><p>{recommendation.suggested_window}</p></div>
                  <span className={`status-pill ${recommendation.irrigation_need === "High" ? "status-pill--danger" : recommendation.irrigation_need === "Medium" ? "status-pill--warning" : ""}`}>{recommendation.irrigation_need} need</span>
                </div>
                <div className="recommendation-card">
                  <div className="recommendation-card__top"><h3>{recommendation.suggested_action}</h3><strong>{recommendation.recommended_volume_liters.toLocaleString()} L</strong></div>
                  {recommendation.warnings.some((warning) => warning.includes("cached weather")) && (
                    <p role="status" className="mt-2 text-sm text-[#9a5547]">
                      This recommendation uses cached weather data.
                    </p>
                  )}
                  <div className="planner-confidence-row">
                    <span>Model confidence</span>
                    <div className="planner-confidence" style={{ background: `conic-gradient(var(--leaf) ${recommendation.model_score_percent}%, var(--surface-soft) 0)` }} aria-label={`Model confidence ${recommendation.model_score_percent.toFixed(1)} percent`}>
                      <span>{recommendation.model_score_percent.toFixed(0)}%</span>
                    </div>
                  </div>
                </div>
                <div className="schedule-list planner-timeline mt-3">
                  {recommendation.schedule_slots.map((slot) => (
                    <div className="schedule-item" key={`${slot.date}-${slot.time}`}>
                      <div className="slot-bucket" aria-label={`${slot.volume_liters.toLocaleString()} liters`}>
                        <span style={{ transform: `scaleY(${Math.min(1, slot.volume_liters / Math.max(1, recommendation.recommended_volume_liters))})` }} />
                      </div>
                      <span className="schedule-item__time">{slot.date}</span>
                      <div className="schedule-item__copy"><strong>{slot.time}</strong><span>{slot.reason}</span></div>
                      <span className="status-pill">{slot.duration_minutes} min · {slot.volume_liters.toLocaleString()} L</span>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
