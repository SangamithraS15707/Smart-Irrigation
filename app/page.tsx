"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "motion/react";
import AppIcon from "../components/AppIcon";
import AppShell from "../components/AppShell";
import CountUp from "../components/CountUp";
import Loader from "../components/Loader";
import MoistureChart from "../components/MoistureChart";
import { usePreferences } from "../components/PreferencesProvider";
import WaterGauge from "../components/WaterGauge";
import { fadeUp, spring, stagger } from "../lib/motion";
import {
  apiRequest,
  clearToken,
  getToken,
  type Farmer,
  type Field,
  type IrrigationAlertEvent,
  type IrrigationRecommendation,
  type SensorReading,
  type Weather,
} from "../lib/api";

const Mascot = dynamic(() => import("../components/Mascot"), { ssr: false });

function weatherCondition(code: number) {
  if (code === 0) return "clear";
  if (code <= 3) return "cloudy";
  if (code >= 45 && code <= 48) return "fog";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}

export default function Home() {
  const router = useRouter();
  const { language, translate } = usePreferences();
  const dateLocale = language === "Kannada" ? "kn-IN" : language === "Hindi" ? "hi-IN" : "en-IN";
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [alerts, setAlerts] = useState<IrrigationAlertEvent[]>([]);
  const [recommendations, setRecommendations] = useState<IrrigationRecommendation[]>([]);
  const [chartFieldId, setChartFieldId] = useState<number | "all">("all");
  const [showAllFields, setShowAllFields] = useState(false);
  const [showAllRecommendations, setShowAllRecommendations] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let active = true;
    async function load() {
      try {
        const [profile, savedFields, savedReadings, savedAlerts] = await Promise.all([
          apiRequest<Farmer>("/auth/me"),
          apiRequest<Field[]>("/fields"),
          apiRequest<SensorReading[]>("/sensors/readings"),
          apiRequest<IrrigationAlertEvent[]>("/alerts/history"),
        ]);
        if (!active) return;
        setFarmer(profile);
        setFields(savedFields);
        setReadings(savedReadings);
        setAlerts(savedAlerts);

        if (savedFields[0]) {
          try {
            setWeather(await apiRequest<Weather>(`/fields/${savedFields[0].id}/weather`));
          } catch {
            setWeather(null);
          }
          const fieldIdsWithReadings = new Set(savedReadings.map((reading) => reading.field_id));
          const recommendationsResult = await Promise.allSettled(
            savedFields
              .filter((field) => fieldIdsWithReadings.has(field.id))
              .map((field) =>
                apiRequest<IrrigationRecommendation>(
                  `/fields/${field.id}/irrigation-recommendation`,
                ),
              ),
          );
          if (!active) return;
          setRecommendations(
            recommendationsResult
              .filter((result): result is PromiseFulfilledResult<IrrigationRecommendation> => result.status === "fulfilled")
              .map((result) => result.value),
          );
        }
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Could not load farm data.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  const latestByField = useMemo(() => {
    const latest = new Map<number, SensorReading>();
    for (const reading of readings) {
      if (!latest.has(reading.field_id)) latest.set(reading.field_id, reading);
    }
    return latest;
  }, [readings]);

  const averageMoisture = readings.length
    ? readings.reduce((sum, reading) => sum + reading.moisture_percent, 0) / readings.length
    : null;

  const chartReadings = useMemo(() => {
    const selected = chartFieldId === "all"
      ? readings
      : readings.filter((reading) => reading.field_id === chartFieldId);
    return [...selected].sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
  }, [chartFieldId, readings]);

  const highNeedCount = recommendations.filter((item) => item.irrigation_need === "High").length;

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <Loader label={translate("Loading your farm data...")} />
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-6">
        <div role="alert" className="empty-panel max-w-md">
          <strong className="block text-[#242923]">{translate("Could not load the dashboard")}</strong>
          <p className="mt-2">{error}</p>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      title="Dashboard"
      eyebrow="Farm overview"
      farmerName={farmer?.name}
      hasAlerts={alerts.length > 0}
    >
      <div className="welcome-row">
        <div>
          <p>{translate("Your fields, water, and weather")}</p>
          <h2>{translate("A little closer to the land.")}</h2>
        </div>
        <Link href="/fields" className="primary-button">
          <AppIcon name="plus" size={18} />
          {translate("Register field")}
        </Link>
      </div>

      {weather && (
        <section className={`weather-hero weather-hero--${weatherCondition(weather.weather_code)}${weather.precipitation_mm > 0 ? " weather-hero--wet" : ""}`}>
          <div className="weather-hero__sky" aria-hidden="true">
            <span className="weather-hero__sun" />
            <span className="weather-hero__cloud weather-hero__cloud--one" />
            <span className="weather-hero__cloud weather-hero__cloud--two" />
            <span className="weather-hero__rain" />
          </div>
          <div className="weather-hero__copy">
            <span className="weather-hero__label">{weather.location} · {translate("Field weather")}</span>
            <div className="weather-hero__temperature">
              <strong>{weather.temperature_c.toFixed(0)}°</strong>
              <Mascot size={96} mood="dance" />
            </div>
            <span>{weather.precipitation_mm > 0
              ? `${weather.precipitation_mm} mm ${translate("rain today")}`
              : `${weather.humidity_percent}% ${translate("humidity")} · ${weather.wind_speed_kmh} km/h ${translate("wind")}`}</span>
          </div>
        </section>
      )}

      <motion.div className="metrics-grid dashboard-metrics-grid" variants={stagger} initial="hidden" animate="show">
        <motion.article className="metric-card" variants={fadeUp} whileHover={{ y: -3 }} transition={spring.gentle}>
          <div className="metric-card__top"><span>{translate("Total fields")}</span><span className="metric-card__icon"><AppIcon name="field" size={17} /></span></div>
          <strong><CountUp value={fields.length} /></strong><small>{translate("Registered plots")}</small><svg className="metric-sparkline" viewBox="0 0 64 20" aria-hidden="true"><path d="M1 17 13 12 23 14 35 6 46 10 63 2" /></svg>
        </motion.article>
        <motion.article className="metric-card" variants={fadeUp} whileHover={{ y: -3 }} transition={spring.gentle}>
          <div className="metric-card__top"><span>{translate("Avg. moisture")}</span><span className="metric-card__icon"><AppIcon name="sensor" size={17} /></span></div>
          <strong>{averageMoisture === null ? "—" : <CountUp value={averageMoisture} decimals={1} suffix="%" />}</strong><small>{translate("Across recorded readings")}</small><svg className="metric-sparkline" viewBox="0 0 64 20" aria-hidden="true"><path d="M1 4 13 7 23 5 35 13 46 9 63 16" /></svg>
        </motion.article>
        <motion.article className="metric-card" variants={fadeUp} whileHover={{ y: -3 }} transition={spring.gentle}>
          <div className="metric-card__top"><span>{translate("Need irrigation")}</span><span className="metric-card__icon"><AppIcon name="calendar" size={17} /></span></div>
          <strong><CountUp value={highNeedCount} /></strong><small>{translate("High-need recommendations")}</small><svg className="metric-sparkline" viewBox="0 0 64 20" aria-hidden="true"><path d="M1 14 13 6 23 12 35 4 46 9 63 3" /></svg>
        </motion.article>
        <motion.article className="metric-card" variants={fadeUp} whileHover={{ y: -3 }} transition={spring.gentle}>
          <div className="metric-card__top"><span>{translate("Active alerts")}</span><span className="metric-card__icon"><AppIcon name="bell" size={17} /></span></div>
          <strong><CountUp value={alerts.length} /></strong><small>{translate("Recent field events")}</small><svg className="metric-sparkline" viewBox="0 0 64 20" aria-hidden="true"><path d="M1 16 13 13 23 16 35 8 46 11 63 2" /></svg>
        </motion.article>
      </motion.div>

      <div className="dashboard-grid">
        <div>
          <section className="content-panel">
            <div className="section-heading">
              <div><h2>{translate("Fields")}</h2><p>{translate("Current conditions across your farm")}</p></div>
              <Link href="/fields" className="secondary-button">{translate("View all")}</Link>
            </div>
            {fields.length === 0 ? (
              <div className="empty-panel empty-field-state">
                <Mascot size={110} mood="idle" />
                <span>{translate("No fields yet.")} <Link href="/fields" className="font-bold">{translate("Register your first field")}</Link> {translate("to get started.")}</span>
              </div>
            ) : (
              <>
                <div className="field-grid" id="dashboard-field-cards">
                  {fields.slice(0, showAllFields ? fields.length : 4).map((field) => {
                    const latest = latestByField.get(field.id);
                    const moisture = latest?.moisture_percent;
                    const status = moisture === undefined ? "No readings" : moisture < 25 ? "Needs water" : moisture < 40 ? "Watch" : "Healthy";
                    const statusClass = moisture !== undefined && moisture < 25 ? " status-pill--danger" : moisture !== undefined && moisture < 40 ? " status-pill--warning" : "";
                    return (
                      <article className="field-card-new" key={field.id}>
                        <div className="field-card-new__head">
                          <div><h3>{field.field_name}</h3><p className="field-card-new__meta">{field.location}</p></div>
                          <span className={`status-pill${statusClass}${moisture !== undefined && moisture < 25 ? " status-pill--pulse" : ""}`}>{translate(status)}</span>
                        </div>
                        <div className="field-card-new__stats">
                          <div><span>{translate("Crop")}</span><strong>{field.crop}</strong></div>
                          <div><span>{translate("Area")}</span><strong>{field.area_acres} ac</strong></div>
                        </div>
                        {moisture !== undefined && (
                          <div className="field-card-new__moisture">
                            <WaterGauge moisture={moisture} />
                            <div className="field-card-new__moisture-copy">
                              <strong>{moisture.toFixed(1)}%</strong>
                              <span>{translate(moisture < 25 ? "Needs water · act soon" : moisture < 40 ? "Water level is getting low" : "Moisture is in a healthy range")}</span>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
                {fields.length > 4 && (
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      className="secondary-button"
                      aria-controls="dashboard-field-cards"
                      aria-expanded={showAllFields}
                      onClick={() => setShowAllFields((showing) => !showing)}
                    >
                      {showAllFields ? translate("Show less") : `${translate("Show more")} (${fields.length - 4})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="content-panel mt-[18px]">
            <div className="section-heading">
              <div><h2>{translate("Soil moisture")}</h2><p>{translate("Recorded sensor readings")}</p></div>
              <select
                className="secondary-button"
                value={chartFieldId}
                onChange={(event) => setChartFieldId(event.target.value === "all" ? "all" : Number(event.target.value))}
                aria-label={translate("Select field")}
              >
                <option value="all">{translate("All fields")}</option>
                {fields.map((field) => <option key={field.id} value={field.id}>{field.field_name}</option>)}
              </select>
            </div>
            <MoistureChart readings={chartReadings} fields={fields} compareFields={chartFieldId === "all"} />
          </section>
        </div>

        <aside>
          <section className="content-panel">
            <div className="section-heading"><div><h2>{translate("Local weather")}</h2><p>{weather?.location || translate("Weather location")}</p></div></div>
            {weather ? (
              <div className="weather-card">
                {weather.is_stale && <p role="status" className="mb-3 text-sm text-[#9a5547]">Showing cached weather because the provider is rate-limited.</p>}
                <div className="weather-card__now">
                  <div className="weather-card__temp">{weather.temperature_c.toFixed(0)}<sup>°C</sup></div>
                  <span className="weather-card__icon"><AppIcon name="cloud" size={24} /></span>
                </div>
                <div className="weather-card__location">{weather.location}</div>
                <div className="weather-card__details">
                  <div><span>{translate("Humidity")}</span><strong>{weather.humidity_percent}%</strong></div>
                  <div><span>{translate("Rain")}</span><strong>{weather.precipitation_mm} mm</strong></div>
                  <div><span>{translate("Wind")}</span><strong>{weather.wind_speed_kmh} km/h</strong></div>
                </div>
              </div>
            ) : (
              <div className="empty-panel">{translate("Weather is not available.")}</div>
            )}
          </section>

          <section className="content-panel mt-[18px]">
            <div className="section-heading"><div><h2>{translate("Irrigation guidance")}</h2><p>{translate("ML recommendations")}</p></div></div>
            {recommendations.length === 0 ? (
              <div className="empty-panel">{translate("Add sensor readings to receive recommendations.")}</div>
            ) : (
              <>
                <div className="recommendation-list" id="dashboard-recommendations">
                  {recommendations.slice(0, showAllRecommendations ? recommendations.length : 2).map((recommendation) => {
                    const field = fields.find((item) => item.id === recommendation.field_id);
                    return (
                      <article className="recommendation-card" key={recommendation.field_id}>
                        <div className="recommendation-card__top">
                          <h3>{field?.field_name || `Field ${recommendation.field_id}`}</h3>
                          <span className={`status-pill ${recommendation.irrigation_need === "High" ? "status-pill--danger" : recommendation.irrigation_need === "Medium" ? "status-pill--warning" : ""}`}>
                            {translate(`${recommendation.irrigation_need} need`)}
                          </span>
                        </div>
                        <p>{recommendation.suggested_action}</p>
                      </article>
                    );
                  })}
                </div>
                {recommendations.length > 2 && (
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      className="secondary-button"
                      aria-controls="dashboard-recommendations"
                      aria-expanded={showAllRecommendations}
                      onClick={() => setShowAllRecommendations((showing) => !showing)}
                    >
                      {showAllRecommendations ? translate("See less") : `${translate("See more")} (${recommendations.length - 2})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="content-panel mt-[18px]">
            <div className="section-heading"><div><h2>{translate("Recent alerts")}</h2><p>{translate("Latest field events")}</p></div><Link href="/alerts" className="secondary-button">{translate("View")}</Link></div>
            {alerts.length === 0 ? (
              <div className="empty-panel">{translate("No alerts have been generated.")}</div>
            ) : (
              <div className="schedule-list">
                {alerts.slice(0, 4).map((alert) => (
                  <div className="schedule-item" key={alert.id}>
                    <span className="schedule-item__time">{new Date(alert.created_at).toLocaleDateString(dateLocale, { month: "short", day: "numeric" })}</span>
                    <div className="schedule-item__copy"><strong>{alert.field_name}</strong><span>{alert.trigger_reasons[0] || translate(`${alert.irrigation_need} irrigation need`)}</span></div>
                    <span className={`status-pill ${alert.irrigation_need === "High" ? "status-pill--danger" : ""}`}>{alert.irrigation_need}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
