"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import AppIcon from "../../components/AppIcon";
import AppShell from "../../components/AppShell";
import CropIcon from "../../components/CropIcon";
import Loader from "../../components/Loader";
import { useToast } from "../../components/PreferencesProvider";
import { apiRequest, clearToken, getToken, type Farmer, type Field } from "../../lib/api";

type FieldForm = {
  field_name: string;
  location: string;
  sensor_id: string;
  latitude: string;
  longitude: string;
  area_acres: string;
  crop: string;
  growth_stage: string;
  photo_url: string;
};

const emptyForm: FieldForm = {
  field_name: "",
  location: "",
  sensor_id: "",
  latitude: "",
  longitude: "",
  area_acres: "",
  crop: "",
  growth_stage: "",
  photo_url: "",
};

const Mascot = dynamic(() => import("../../components/Mascot"), { ssr: false });
const growthStages = ["Germination", "Seedling", "Vegetative", "Flowering", "Fruiting", "Maturity"];

export default function FieldsPage() {
  const router = useRouter();
  const notify = useToast();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [form, setForm] = useState<FieldForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [cropFilter, setCropFilter] = useState("All crops");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!drawerOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setEditingId(null);
        setForm(emptyForm);
        setDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let active = true;
    Promise.all([apiRequest<Farmer>("/auth/me"), apiRequest<Field[]>("/fields")])
      .then(([profile, savedFields]) => {
        if (!active) return;
        setFarmer(profile);
        setFields(savedFields);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load fields.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [router]);

  const filteredFields = useMemo(() => {
    const term = search.trim().toLowerCase();
    return fields.filter((field) =>
      (cropFilter === "All crops" || field.crop === cropFilter)
      && (!term || `${field.field_name} ${field.location} ${field.crop}`.toLowerCase().includes(term)),
    );
  }, [fields, search, cropFilter]);

  const fieldNameAlreadyUsed = form.field_name.trim().length > 0
    && fields.some((field) =>
      field.id !== editingId
      && field.field_name.trim().toLowerCase() === form.field_name.trim().toLowerCase(),
    );

  function updateField<K extends keyof FieldForm>(key: K, value: FieldForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function edit(field: Field) {
    setEditingId(field.id);
    setForm({
      field_name: field.field_name,
      location: field.location,
      sensor_id: field.sensor_id ?? "",
      latitude: field.latitude?.toString() ?? "",
      longitude: field.longitude?.toString() ?? "",
      area_acres: field.area_acres.toString(),
      crop: field.crop,
      growth_stage: field.growth_stage,
      photo_url: field.photo_url ?? "",
    });
    setError("");
    setDrawerOpen(true);
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(emptyForm);
    setDrawerOpen(false);
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setError("");
    setDrawerOpen(true);
  }

  function useGps() {
    if (!navigator.geolocation) {
      setError("This browser does not support GPS location.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({
          ...current,
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      () => {
        setError("Could not read your GPS location.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (Boolean(form.latitude) !== Boolean(form.longitude)) {
      setError("Enter both GPS coordinates or leave both empty.");
      return;
    }
    if (fieldNameAlreadyUsed) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        area_acres: Number(form.area_acres),
        photo_url: form.photo_url || null,
      };
      const saved = await apiRequest<Field>(
        editingId === null ? "/fields" : `/fields/${editingId}`,
        { method: editingId === null ? "POST" : "PUT", body: JSON.stringify(payload) },
      );
      setFields((current) =>
        editingId === null ? [saved, ...current] : current.map((field) => field.id === saved.id ? saved : field),
      );
      setForm(emptyForm);
      setEditingId(null);
      setDrawerOpen(false);
      notify(editingId === null ? "Field registered." : "Field changes saved.");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "Unable to save the field.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove(field: Field) {
    if (!window.confirm(`Delete "${field.field_name}" and its sensor readings? This cannot be undone.`)) return;
    try {
      await apiRequest<void>(`/fields/${field.id}`, { method: "DELETE" });
      setFields((current) => current.filter((item) => item.id !== field.id));
      if (editingId === field.id) cancelEdit();
      notify("Field deleted.");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "Unable to delete the field.", "error");
    }
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading fields..." /></main>;
  }

  return (
    <AppShell title="My fields" eyebrow="Farm management" farmerName={farmer?.name}>
      <div className="welcome-row">
        <div><p>Land portfolio</p><h2>Manage your fields.</h2></div>
        <button type="button" className="primary-button" onClick={startCreate}><AppIcon name="plus" size={18} />Register field</button>
      </div>

      {error && <div role="alert" className="empty-panel mb-4 text-[#9a5547]">{error}</div>}
      <AnimatePresence>
        {drawerOpen && (
          <div className="field-drawer-layer">
            <motion.button
              className="drawer-backdrop"
              type="button"
              aria-label="Close field form"
              onClick={cancelEdit}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.aside
              className="field-drawer"
              role="dialog"
              aria-modal="true"
              aria-labelledby="field-drawer-title"
              initial={{ opacity: 0, x: 32 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 32 }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
            >
          <div className="section-heading field-drawer__heading">
            <div><span className="field-form__eyebrow">FIELD DETAILS</span><h2 id="field-drawer-title">{editingId === null ? "Register a field" : "Edit field"}</h2><p>Details used for weather and irrigation guidance</p></div>
            <button type="button" className="icon-button" onClick={cancelEdit} aria-label="Close form">×</button>
          </div>
          <form onSubmit={submit} className="field-form">
            <div className="field-form__grid">
              <label className="field-form__field">Field name
                <input value={form.field_name} onChange={(event) => updateField("field_name", event.target.value)} required maxLength={100} placeholder="e.g. North plot" aria-invalid={fieldNameAlreadyUsed || undefined} aria-describedby={fieldNameAlreadyUsed ? "field-name-error" : undefined} />
                {fieldNameAlreadyUsed && <span id="field-name-error" className="field-form__error">A field with this name already exists.</span>}
              </label>
              <label className="field-form__field">Location
                <input value={form.location} onChange={(event) => updateField("location", event.target.value)} required maxLength={255} placeholder="Village or town" />
              </label>
              <label className="field-form__field">Sensor ID <span className="field-form__unit">(optional)</span>
                <input value={form.sensor_id} onChange={(event) => updateField("sensor_id", event.target.value)} maxLength={100} placeholder="e.g. sensor-01" />
              </label>
              <label className="field-form__field">Crop
                <select value={form.crop} onChange={(event) => updateField("crop", event.target.value)} required>
                  <option value="">Select crop</option>
                  {["Wheat", "Rice", "Maize", "Cotton", "Potato", "Sugarcane"].map((crop) => <option key={crop}>{crop}</option>)}
                </select>
              </label>
              <label className="field-form__field">Growth stage
                <select value={form.growth_stage} onChange={(event) => updateField("growth_stage", event.target.value)} required>
                  <option value="">Select stage</option>
                  {["Germination", "Seedling", "Vegetative", "Flowering", "Fruiting", "Maturity"].map((stage) => <option key={stage}>{stage}</option>)}
                </select>
              </label>
              <label className="field-form__field">Area <span className="field-form__unit">(acres)</span>
                <input type="number" min="0.01" step="0.01" value={form.area_acres} onChange={(event) => updateField("area_acres", event.target.value)} required placeholder="e.g. 2.5" />
              </label>
              <label className="field-form__field">Photo URL <span className="field-form__unit">(optional)</span>
                <input type="url" maxLength={500} value={form.photo_url} onChange={(event) => updateField("photo_url", event.target.value)} placeholder="https://" />
              </label>
            </div>
            <section className="field-form__location" aria-labelledby="field-location-title">
              <div className="field-form__location-heading">
                <div><h3 id="field-location-title">Pinpoint your field</h3><p>GPS coordinates improve local weather and irrigation guidance.</p></div>
                <button type="button" className="secondary-button" onClick={useGps} disabled={locating}><AppIcon name="sensor" size={16} />{locating ? "Getting GPS..." : "Use current GPS"}</button>
              </div>
              <div className="field-form__grid">
                <label className="field-form__field">Latitude
                  <input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={(event) => updateField("latitude", event.target.value)} placeholder="Optional" />
                </label>
                <label className="field-form__field">Longitude
                  <input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={(event) => updateField("longitude", event.target.value)} placeholder="Optional" />
                </label>
              </div>
            </section>
            <div className="field-form__actions">
              <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving..." : editingId === null ? "Register field" : "Save changes"}</button>
              {editingId !== null && <button type="button" className="secondary-button" onClick={cancelEdit}>Cancel</button>}
            </div>
          </form>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="field-list-panel">
        <section className="content-panel">
          <div className="section-heading">
            <div><h2>Registered fields</h2><p>{fields.length} total</p></div>
          </div>
          <div className="toolbar">
            <div className="search-box"><AppIcon name="search" size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search fields" /></div>
            <select value={cropFilter} onChange={(event) => setCropFilter(event.target.value)}>
              <option>All crops</option>
              {Array.from(new Set(fields.map((field) => field.crop))).sort().map((crop) => <option key={crop}>{crop}</option>)}
            </select>
          </div>
          {filteredFields.length === 0 ? (
            <div className="empty-panel empty-field-state">
              <Mascot size={110} mood="idle" />
              <span>{fields.length === 0 ? "No fields yet. Register your first field to begin." : "No fields match this view."}</span>
            </div>
          ) : (
            <div className="field-grid">
              <AnimatePresence mode="popLayout">
              {filteredFields.map((field) => {
                const stageIndex = growthStages.indexOf(field.growth_stage);
                return (
                <motion.article
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ type: "spring", stiffness: 280, damping: 26 }}
                  className="field-card-new"
                  key={field.id}
                >
                  <div className="field-card-new__head">
                    <div className="field-card-new__identity"><CropIcon crop={field.crop} /><div><h3>{field.field_name}</h3><p className="field-card-new__meta">{field.location}</p></div></div>
                    <span className="status-pill">Registered</span>
                  </div>
                  <div className="field-card-new__stats">
                    <div><span>Crop</span><strong>{field.crop}</strong></div>
                    <div><span>Area</span><strong>{field.area_acres} ac</strong></div>
                    <div><span>Stage</span><strong>{field.growth_stage}</strong></div>
                  </div>
                  <div className="growth-stage">
                    <div className="stage-stepper" aria-label={`${field.growth_stage} growth stage`}>
                      {growthStages.map((stage, index) => <span key={stage} className={index <= stageIndex ? "complete" : ""} aria-label={stage} title={stage} aria-current={index === stageIndex ? "step" : undefined} />)}
                    </div>
                    <small>{field.growth_stage}</small>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Link
                      href={`/fields/${field.id}`}
                      className="secondary-button"
                      aria-label={`Open ${field.field_name}`}
                    >
                      Open field
                    </Link>
                    <button type="button" className="secondary-button" onClick={() => edit(field)}>Edit</button>
                    <button type="button" className="secondary-button text-[#9a5547]" onClick={() => void remove(field)}>Delete</button>
                  </div>
                </motion.article>
              )})}
              </AnimatePresence>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
