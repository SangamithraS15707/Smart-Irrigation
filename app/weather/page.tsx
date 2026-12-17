"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppIcon from "../../components/AppIcon";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import { apiRequest, clearToken, getToken, type Farmer, type Field, type Weather } from "../../lib/api";

function weatherMood(code: number) {
  if (code === 0) return "clear";
  if (code >= 95) return "storm";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 1 && code <= 3) || (code >= 45 && code <= 48) || (code >= 71 && code <= 77) || code === 85 || code === 86) return "cloudy";
  return "clear";
}

export default function WeatherPage() {
  const router = useRouter();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [location, setLocation] = useState("");
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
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
        if (savedFields[0]) {
          setLocation(savedFields[0].location);
          try {
            setWeather(await apiRequest<Weather>(`/fields/${savedFields[0].id}/weather`));
          } catch {
            setWeather(null);
          }
        }
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load weather.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!location.trim()) { setError("Enter a town or city."); return; }
    setSearching(true);
    setError("");
    try {
      setWeather(await apiRequest<Weather>(`/weather/current?location=${encodeURIComponent(location.trim())}`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Weather is unavailable.");
    } finally {
      setSearching(false);
    }
  }

  function useGps() {
    if (!navigator.geolocation) { setError("GPS is not supported by this browser."); return; }
    setSearching(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          setWeather(await apiRequest<Weather>(`/weather/current?latitude=${position.coords.latitude}&longitude=${position.coords.longitude}`));
        } catch (requestError) {
          setError(requestError instanceof Error ? requestError.message : "Weather is unavailable.");
        } finally {
          setSearching(false);
        }
      },
      () => { setError("Could not read your location."); setSearching(false); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading weather..." /></main>;

  return (
    <AppShell title="Weather" eyebrow="Local forecast" farmerName={farmer?.name}>
      <div className="welcome-row">
        <div><p>{fields.length} registered fields</p><h2>Local farm weather.</h2></div>
      </div>
      <section className="content-panel mb-[18px]">
        <form onSubmit={search} className="toolbar">
          <div className="search-box"><AppIcon name="search" size={16} /><input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Town or city" /></div>
          <button type="submit" className="primary-button" disabled={searching}>{searching ? "Checking..." : "Get weather"}</button>
          <button type="button" className="secondary-button" onClick={useGps} disabled={searching}><AppIcon name="sensor" size={16} />Use GPS</button>
        </form>
      </section>
      {error && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">{error}</div>}
      {weather?.is_stale && (
        <div role="status" className="empty-panel mb-4 text-[#9a5547]">
          Showing cached weather because the weather provider is rate-limited.
        </div>
      )}
      {weather ? (
        <section className={`weather-scene weather-scene--${weatherMood(weather.weather_code)}${weather.precipitation_mm > 0 ? " weather-scene--wet" : ""}`}>
          <div className="weather-scene__art" aria-hidden="true">
            <span className="weather-scene__sun" />
            <span className="weather-scene__cloud weather-scene__cloud--one" style={{ animationDuration: `${Math.max(5, 36 - weather.wind_speed_kmh)}s` }} />
            <span className="weather-scene__cloud weather-scene__cloud--two" style={{ animationDuration: `${Math.max(5, 42 - weather.wind_speed_kmh)}s` }} />
            <span className="weather-scene__rain" />
            <span className="weather-scene__horizon" />
          </div>
          <div className="weather-scene__content">
            <div className="weather-card__now">
              <div><div className="weather-card__temp">{weather.temperature_c.toFixed(0)}<sup>°C</sup></div><div className="weather-card__location">{weather.location}</div></div>
              <span className="weather-card__icon"><AppIcon name="cloud" size={28} /></span>
            </div>
            <div className="weather-details">
              <div className="weather-detail-chip"><AppIcon name="sensor" size={18} /><span>Humidity</span><strong>{weather.humidity_percent}%</strong></div>
              <div className="weather-detail-chip"><AppIcon name="cloud" size={18} /><span>Rainfall</span><strong>{weather.precipitation_mm} mm</strong></div>
              <div className="weather-detail-chip"><AppIcon name="cloud" size={18} /><span>Next 24h rain</span><strong>{weather.forecast_rainfall_mm.toFixed(1)} mm</strong></div>
              <div className="weather-detail-chip"><AppIcon name="sparkles" size={18} /><span>Wind</span><strong>{weather.wind_speed_kmh} km/h</strong></div>
            </div>
          </div>
        </section>
      ) : (
        <section className="content-panel"><div className="empty-panel">Weather is not available for this location.</div></section>
      )}
    </AppShell>
  );
}
