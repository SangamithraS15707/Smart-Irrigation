const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";
const TOKEN_KEY = "smart-irrigation-token";

export type Farmer = {
  id: number;
  name: string;
  mobile: string;
  email: string | null;
};

export type Field = {
  id: number;
  farmer_id: number | null;
  farmer_name: string;
  field_name: string;
  location: string;
  sensor_id: string | null;
  latitude: number | null;
  longitude: number | null;
  area_acres: number;
  crop: string;
  growth_stage: string;
  photo_url: string | null;
};

export type SensorReading = {
  id: number;
  field_id: number;
  sensor_id: string;
  moisture_percent: number;
  recorded_at: string;
};

export type IrrigationRecord = {
  id: number;
  field_id: number;
  volume_liters: number;
  recorded_at: string;
  notes: string | null;
};

export type Weather = {
  location: string;
  time: string;
  temperature_c: number;
  humidity_percent: number;
  precipitation_mm: number;
  wind_speed_kmh: number;
  weather_code: number;
  forecast_rainfall_mm: number;
  is_stale: boolean;
};

export type IrrigationRecommendation = {
  field_id: number;
  irrigation_need: "Low" | "Medium" | "High";
  model_score_percent: number;
  suggested_window: string;
  suggested_action: string;
  model_name: string;
  dataset_rows: number;
  dataset_source: string;
  model_evaluations: Record<
    string,
    { accuracy_percent: number; macro_f1_percent: number }
  >;
  warnings: string[];
  recommended_volume_liters: number;
  liters_per_acre: number;
  forecast_rainfall_mm: number;
  previous_irrigation_mm: number;
  schedule_slots: Array<{
    date: string;
    time: string;
    duration_minutes: number;
    volume_liters: number;
    reason: string;
  }>;
};

export type FieldChatMessage = {
  role: "user" | "model";
  content: string;
};

export type FieldAssistantResponse = {
  answer: string;
  field_id: number;
  irrigation_need: "Low" | "Medium" | "High" | null;
  recommended_volume_liters: number | null;
};

export type FieldAlertSettings = {
  field_id: number;
  moisture_threshold_percent: number;
  minimum_model_confidence_percent: number;
  sensor_failure_after_hours: number;
  push_enabled: boolean;
  sms_enabled: boolean;
  email_enabled: boolean;
  supervisor_emails: string[];
};

export type SensorHealthEvent = {
  id: number;
  field_id: number;
  field_name: string;
  sensor_id: string;
  reason: string;
  delivery_status: Record<string, string>;
  created_at: string;
  resolved_at: string | null;
};

export type TranslationBatchResponse = {
  translated_texts: Record<string, string>;
};

export type TranslationResponse = {
  translated_text: string;
};

export type IrrigationAlertEvent = {
  id: number;
  field_id: number;
  field_name: string;
  sensor_reading_id: number;
  soil_moisture_percent: number;
  irrigation_need: "Low" | "Medium" | "High" | "Unavailable";
  model_score_percent: number;
  trigger_reasons: string[];
  delivery_status: Record<string, string>;
  created_at: string;
};

export type LoginResponse = {
  access_token: string;
  token_type: string;
  farmer: Farmer;
};

export function getToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  authenticated = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = authenticated ? getToken() : null;
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new Error("Cannot connect to the backend. Check that the API is running.");
  }

  const body = await response.text();
  let payload: unknown;
  try {
    payload = body ? JSON.parse(body) : undefined;
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    payload = body;
  }

  if (!response.ok) {
    const detail =
      typeof payload === "object" &&
      payload !== null &&
      "detail" in payload &&
      typeof payload.detail === "string"
        ? payload.detail
        : `Request failed (${response.status})`;
    throw new Error(detail);
  }

  return payload as T;
}

export async function downloadApiFile(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, { headers });
  if (!response.ok) {
    const body = await response.text();
    let detail = `Request failed (${response.status})`;
    try {
      const payload: unknown = body ? JSON.parse(body) : undefined;
      if (
        typeof payload === "object"
        && payload !== null
        && "detail" in payload
        && typeof payload.detail === "string"
      ) {
        detail = payload.detail;
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    throw new Error(detail);
  }

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
