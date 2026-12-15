"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import { usePreferences, useToast } from "../../components/PreferencesProvider";
import { apiRequest, clearToken, getToken, type Farmer } from "../../lib/api";

export default function SettingsPage() {
  const router = useRouter();
  const { language, setLanguage } = usePreferences();
  const notify = useToast();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    let active = true;
    apiRequest<Farmer>("/auth/me")
      .then((profile) => {
        if (!active) return;
        setFarmer(profile);
        setEmail(profile.email || "");
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load settings.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const updated = await apiRequest<Farmer>("/auth/me/email", {
        method: "PUT",
        body: JSON.stringify({ email }),
      });
      setFarmer(updated);
      setLanguage(language);
      notify("Account preferences saved.");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "Unable to save settings.", "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading settings..." /></main>;

  const initials = farmer?.name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase() || "F";

  return (
    <AppShell title="Settings" eyebrow="Account" farmerName={farmer?.name}>
      <div className="welcome-row"><div><p>Profile and preferences</p><h2>Account settings.</h2></div></div>
      <section className="content-panel" style={{ maxWidth: 720 }}>
        <div className="settings-profile">
          <div className="settings-avatar" aria-hidden="true">{initials}</div>
          <div><strong>{farmer?.name}</strong><span>SmartFarm account</span></div>
        </div>
        <form onSubmit={save} className="grid gap-4">
          <div className="settings-group">
            <h3>Profile</h3>
          <label className="text-xs font-bold text-[#687068]">Full name
            <input className="mt-2 block w-full" value={farmer?.name || ""} disabled />
          </label>
          <label className="text-xs font-bold text-[#687068]">Mobile number
            <input className="mt-2 block w-full" value={farmer?.mobile || ""} disabled />
          </label>
          <label className="text-xs font-bold text-[#687068]">Email address
            <input type="email" className="mt-2 block w-full" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} />
          </label>
          </div>
          <div className="settings-group">
            <h3>Display language</h3>
            <div className="language-cards" role="radiogroup" aria-label="Display language">
              {[
                { label: "English", native: "English", detail: "English" },
                { label: "Hindi", native: "हिन्दी", detail: "Hindi" },
                { label: "Kannada", native: "ಕನ್ನಡ", detail: "Kannada" },
              ].map((option) => (
                <button key={option.label} type="button" className={`language-card${language === option.label ? " selected" : ""}`} role="radio" aria-checked={language === option.label} onClick={() => setLanguage(option.label)}>
                  <strong>{option.native}</strong><span>{option.detail}</span>
                </button>
              ))}
            </div>
            <p className="settings-language-note">Your language preference is shared across the dashboard.</p>
          </div>
          {error && <p role="alert" className="text-sm text-[#9a5547]">{error}</p>}
          <button type="submit" className="primary-button w-fit" disabled={saving}>{saving ? "Saving..." : "Save preferences"}</button>
        </form>
      </section>
    </AppShell>
  );
}
