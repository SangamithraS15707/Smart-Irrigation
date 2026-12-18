"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import { useToast } from "../../components/PreferencesProvider";
import {
  apiRequest,
  clearToken,
  getToken,
  type Farmer,
  type Field,
  type FieldAlertSettings,
  type IrrigationAlertEvent,
  type SensorHealthEvent,
} from "../../lib/api";

function decodeVapidPublicKey(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const decoded = window.atob(base64);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes.buffer;
}

export default function AlertsPage() {
  const router = useRouter();
  const notify = useToast();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [fieldId, setFieldId] = useState<number | null>(null);
  const [settings, setSettings] = useState<FieldAlertSettings | null>(null);
  const [history, setHistory] = useState<IrrigationAlertEvent[]>([]);
  const [sensorHealthHistory, setSensorHealthHistory] = useState<SensorHealthEvent[]>([]);
  const [emailDraft, setEmailDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    let active = true;
    async function load() {
      try {
        const [profile, savedFields, savedHistory, savedSensorHealth] = await Promise.all([
          apiRequest<Farmer>("/auth/me"),
          apiRequest<Field[]>("/fields"),
          apiRequest<IrrigationAlertEvent[]>("/alerts/history"),
          apiRequest<SensorHealthEvent[]>("/alerts/sensor-health"),
        ]);
        if (!active) return;
        setFarmer(profile);
        setFields(savedFields);
        setHistory(savedHistory);
        setSensorHealthHistory(savedSensorHealth);
        if (savedFields[0]) {
          setFieldId(savedFields[0].id);
          setSettings(await apiRequest<FieldAlertSettings>(`/fields/${savedFields[0].id}/alert-settings`));
        }
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load alerts.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    const supported = (
      window.isSecureContext
      && "serviceWorker" in navigator
      && "PushManager" in window
      && "Notification" in window
    );
    if (!supported) return;

    let active = true;
    void navigator.serviceWorker.ready
      .then((registration) => {
        if (active) setPushSupported(true);
        return registration.pushManager.getSubscription();
      })
      .then((subscription) => {
        if (active) setPushSubscribed(subscription !== null);
      })
      .catch((pushError: unknown) => {
        console.error("Unable to check browser push subscription.", pushError);
      });
    return () => { active = false; };
  }, []);

  async function changeField(value: number) {
    setFieldId(value);
    setError("");
    try {
      setSettings(await apiRequest<FieldAlertSettings>(`/fields/${value}/alert-settings`));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load alert settings.");
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!fieldId || !settings) return;
    const pendingEmails = emailDraft.split(/[,\s]+/).map((value) => value.trim()).filter(Boolean);
    if (pendingEmails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      setError("Enter valid supervisor email addresses.");
      return;
    }
    const supervisorEmails = [...new Set([...settings.supervisor_emails, ...pendingEmails])];
    if (settings.email_enabled && supervisorEmails.length === 0) {
      setError("Add a supervisor email before enabling email alerts.");
      return;
    }
    if (settings.push_enabled && !pushSubscribed) {
      setError("Enable browser notifications before turning on push alerts.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      setSettings(await apiRequest<FieldAlertSettings>(`/fields/${fieldId}/alert-settings`, {
        method: "PUT",
        body: JSON.stringify({
          moisture_threshold_percent: settings.moisture_threshold_percent,
          minimum_model_confidence_percent: settings.minimum_model_confidence_percent,
          sensor_failure_after_hours: settings.sensor_failure_after_hours,
          push_enabled: settings.push_enabled,
          sms_enabled: settings.sms_enabled,
          email_enabled: settings.email_enabled,
          supervisor_emails: supervisorEmails,
        }),
      }));
      setEmailDraft("");
      notify("Alert preferences saved.");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "Unable to save alert preferences.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function enablePush() {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!publicKey) {
      notify("The browser push public key is not configured.", "error");
      return;
    }
    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Allow notifications in your browser to enable push alerts.");
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(publicKey),
      });
      const serialized = subscription.toJSON();
      if (!serialized.keys?.p256dh || !serialized.keys.auth) {
        throw new Error("The browser did not provide a valid push subscription.");
      }
      await apiRequest("/push/subscriptions", {
        method: "POST",
        body: JSON.stringify(serialized),
      });
      setPushSubscribed(true);
      notify("Browser notifications enabled.");
    } catch (pushError) {
      notify(
        pushError instanceof Error ? pushError.message : "Unable to enable browser notifications.",
        "error",
      );
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await apiRequest("/push/subscriptions", {
          method: "DELETE",
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setPushSubscribed(false);
      setSettings((current) => current ? { ...current, push_enabled: false } : current);
      notify("Browser notifications disabled.");
    } catch (pushError) {
      notify(
        pushError instanceof Error ? pushError.message : "Unable to disable browser notifications.",
        "error",
      );
    } finally {
      setPushBusy(false);
    }
  }

  function addEmailChips() {
    const candidates = emailDraft.split(/[,\s]+/).map((value) => value.trim()).filter(Boolean);
    if (candidates.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      setError("Enter valid supervisor email addresses.");
      return;
    }
    setSettings((current) => current
      ? { ...current, supervisor_emails: [...new Set([...current.supervisor_emails, ...candidates])] }
      : current);
    setEmailDraft("");
    setError("");
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading alerts..." /></main>;

  return (
    <AppShell title="Alerts" eyebrow="Notifications" farmerName={farmer?.name} hasAlerts={history.length > 0}>
      <div className="welcome-row"><div><p>Field conditions</p><h2>Stay ahead of irrigation needs.</h2></div></div>
      {error && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">{error}</div>}
      <section className="content-panel mb-4">
        <div className="section-heading">
          <div>
            <h2>Browser notifications</h2>
            <p>{pushSubscribed ? "This browser is subscribed to notifications." : "Enable this browser to receive field alert notifications."}</p>
          </div>
          {pushSupported && (
            <button
              type="button"
              className="primary-button"
              disabled={pushBusy}
              onClick={() => void (pushSubscribed ? disablePush() : enablePush())}
            >
              {pushBusy ? "Updating..." : pushSubscribed ? "Disable notifications" : "Enable notifications"}
            </button>
          )}
        </div>
        {!pushSupported && <p className="text-sm text-[#687068]">Push notifications require a supported browser and a secure connection (localhost is supported).</p>}
      </section>
      <div className="dashboard-grid alerts-page-grid">
        <section className="content-panel">
          <div className="section-heading"><div><h2>Alert preferences</h2><p>Applied to new sensor readings</p></div></div>
          {fields.length === 0 ? (
            <div className="empty-panel">Register a field to configure alerts.</div>
          ) : settings ? (
            <form onSubmit={save} className="grid gap-4">
              <label className="text-xs font-bold text-[#687068]">Field
                <select className="mt-2 block w-full" value={fieldId ?? ""} onChange={(event) => void changeField(Number(event.target.value))}>
                  {fields.map((field) => <option key={field.id} value={field.id}>{field.field_name}</option>)}
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-[#687068]">Moisture threshold
                  <input type="number" min="0" max="100" step="0.1" className="mt-2 block w-full" value={settings.moisture_threshold_percent} onChange={(event) => setSettings({ ...settings, moisture_threshold_percent: Number(event.target.value) })} />
                </label>
                <label className="text-xs font-bold text-[#687068]">Minimum model confidence
                  <input type="number" min="0" max="100" step="0.1" className="mt-2 block w-full" value={settings.minimum_model_confidence_percent} onChange={(event) => setSettings({ ...settings, minimum_model_confidence_percent: Number(event.target.value) })} />
                </label>
                <label className="text-xs font-bold text-[#687068]">Sensor silent for (hours)
                  <input type="number" min="1" max="168" step="1" className="mt-2 block w-full" value={settings.sensor_failure_after_hours} onChange={(event) => setSettings({ ...settings, sensor_failure_after_hours: Number(event.target.value) })} />
                </label>
              </div>
              <label className="switch-row">
                <span>Browser push alerts</span>
                <input type="checkbox" role="switch" checked={settings.push_enabled} onChange={(event) => setSettings({ ...settings, push_enabled: event.target.checked })} />
              </label>
              <label className="switch-row">
                <span>SMS alerts</span>
                <input type="checkbox" role="switch" checked={settings.sms_enabled} onChange={(event) => setSettings({ ...settings, sms_enabled: event.target.checked })} />
              </label>
              <label className="switch-row">
                <span>Email alerts</span>
                <input type="checkbox" role="switch" checked={settings.email_enabled} onChange={(event) => setSettings({ ...settings, email_enabled: event.target.checked })} />
              </label>
              {settings.email_enabled && (
                <div className="email-chip-field">
                  <label htmlFor="supervisor-email">Supervisor emails</label>
                  <div className="email-chips">
                    {settings.supervisor_emails.map((email) => (
                      <span className="email-chip" key={email}>{email}<button type="button" aria-label={`Remove ${email}`} onClick={() => setSettings({ ...settings, supervisor_emails: settings.supervisor_emails.filter((item) => item !== email) })}>×</button></span>
                    ))}
                    <input
                      id="supervisor-email"
                      value={emailDraft}
                      onChange={(event) => setEmailDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === ",") {
                          event.preventDefault();
                          addEmailChips();
                        }
                      }}
                      onBlur={() => { if (emailDraft.trim()) addEmailChips(); }}
                      placeholder="Type email and press Enter"
                      aria-describedby="email-chip-help"
                    />
                  </div>
                  <small id="email-chip-help">Press Enter or comma to add each email.</small>
                </div>
              )}
              <button type="submit" className="primary-button w-fit" disabled={saving}>{saving ? "Saving..." : "Save preferences"}</button>
            </form>
          ) : null}
        </section>

        <section className="content-panel">
          <div className="section-heading"><div><h2>Alert history</h2><p>Recent generated events</p></div></div>
          {history.length === 0 ? (
            <div className="empty-panel">No alerts have been generated.</div>
          ) : (
            <div className="schedule-list">
              {history.map((alert, index) => (
                <motion.div
                  className={`schedule-item alert-timeline-item alert-timeline-item--${alert.irrigation_need.toLowerCase()}`}
                  key={alert.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.045 }}
                >
                  <span className="schedule-item__time">{new Date(alert.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                  <div className="schedule-item__copy"><strong>{alert.field_name}</strong><span>{alert.trigger_reasons.join(" · ") || "Irrigation condition detected"}</span></div>
                  <span className={`status-pill ${alert.irrigation_need === "High" ? "status-pill--danger" : ""}`}>{alert.irrigation_need}</span>
                  <div className="delivery-badges">
                    {Object.entries(alert.delivery_status)
                      .filter(([channel, status]) => (
                        ["email", "sms", "push"].includes(channel.toLowerCase())
                        && status.toLowerCase() !== "disabled"
                      ))
                      .map(([channel, status]) => {
                        const normalized = status.toLowerCase();
                        const state = normalized.startsWith("partial")
                          ? "partial"
                          : normalized.startsWith("sent") || normalized.startsWith("accepted") || normalized.startsWith("delivered")
                            ? "sent"
                            : "failed";
                        const label = channel.toLowerCase() === "email"
                          ? "Email"
                          : channel.toLowerCase() === "push"
                            ? "Push"
                            : "SMS";
                        const displayState = state === "partial"
                          ? status
                          : (
                          channel.toLowerCase() === "push"
                          && normalized.startsWith("accepted")
                        )
                          ? "accepted"
                          : state;
                        return <span key={channel} className={`delivery-badge delivery-badge--${state}`}>{label} {displayState}</span>;
                      })}
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </section>
        <section className="content-panel">
          <div className="section-heading"><div><h2>Sensor health</h2><p>Missing readings and recovery events</p></div></div>
          {sensorHealthHistory.length === 0 ? (
            <div className="empty-panel">No sensor outages have been detected.</div>
          ) : (
            <div className="schedule-list">
              {sensorHealthHistory.map((event) => (
                <div className="schedule-item" key={event.id}>
                  <span className="schedule-item__time">{new Date(event.created_at).toLocaleDateString()}</span>
                  <div className="schedule-item__copy">
                    <strong>{event.field_name} · {event.sensor_id}</strong>
                    <span>{event.reason}{event.resolved_at ? ` · Resolved ${new Date(event.resolved_at).toLocaleString()}` : " · Still active"}</span>
                  </div>
                  <span className={`status-pill${event.resolved_at ? "" : " status-pill--danger"}`}>{event.resolved_at ? "Resolved" : "Sensor issue"}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
