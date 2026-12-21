// Cliente tipado para la API publica de Reservit (URiT) del negocio dmente.
// Contrato verificado en reservit/src/public.ts, bookings.ts, availability.ts y policies.ts.

export const RESERVIT_API = (
  process.env.NEXT_PUBLIC_RESERVIT_API || "https://reservit.urit.services"
).replace(/\/+$/, "");

export const RESERVIT_BUSINESS = "dmente";
const DEFAULT_TIMEOUT_MS = 4500;

export interface ReservitServiceDuration {
  min_minutes: number;
  step_minutes: number;
  max_minutes: number | null;
}

export interface ReservitService {
  code: string;
  name: string;
  duration: ReservitServiceDuration;
  price_per_hour_cents: number | null;
  deposit_percent: number | null;
  currency: string;
  active: boolean;
  web_visible: boolean;
}

export interface ReservitResource {
  code: string;
  name: string;
  kind: string;
  capacity: number;
  timezone: string;
  active: boolean;
}

export interface ReservitResourcesResponse {
  business: {
    slug: string;
    name: string;
    timezone: string;
  };
  resources: ReservitResource[];
  services: ReservitService[];
}

export interface ReservitFreeRange {
  start: string;
  end: string;
  start_local: string;
  end_local: string;
  resources?: string[];
}

export interface ReservitAvailabilityResponse {
  service?: string;
  resource?: string;
  timezone: string;
  from: string;
  until: string;
  duration?: ReservitServiceDuration;
  free: ReservitFreeRange[];
  busy?: Array<{
    start: string;
    end: string;
    start_local: string;
    end_local: string;
  }>;
}

export interface ReservitQuote {
  service: string;
  start: string;
  end: string;
  start_local: string;
  end_local: string;
  timezone: string;
  duration_minutes: number;
  currency: string;
  price_per_hour_cents: number | null;
  total_cents: number | null;
  deposit_cents: number | null;
  balance_cents: number | null;
  payment_status?: string;
  quoted_at: string;
}

export interface ReservitQuoteResponse {
  quote: ReservitQuote;
}

export interface ReservitBookingPayload {
  service?: string;
  resource?: string;
  resources?: string[];
  start: string;
  end: string;
  name: string;
  email?: string;
  phone?: string;
  note?: string;
  extras?: string[];
}

export interface ReservitPublicBooking {
  id: string;
  service: string | null;
  resources: string[];
  start: string;
  end: string;
  start_local: string;
  end_local: string;
  timezone: string;
  status: string;
  cancel_token: string | null;
  client_url?: string | null;
  pricing?: {
    currency: string;
    price_per_hour_cents: number | null;
    total_cents: number | null;
    deposit_cents: number | null;
    balance_cents: number | null;
  };
}

export interface ReservitBookingResponse {
  booking: ReservitPublicBooking;
  client_url?: string | null;
  replayed?: boolean;
}

export class ReservitError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = "ReservitError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function addMinutesIso(startIso: string, durationMinutes: number): string {
  const ms = Date.parse(startIso);
  if (Number.isNaN(ms)) {
    throw new ReservitError("Fecha de inicio invalida", 400, "invalid_start");
  }
  return new Date(ms + durationMinutes * 60_000).toISOString();
}

export function generateIdempotencyKey(): string {
  const ts = Date.now().toString(36);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `dmente_${ts}_${hex}`;
  }
  const rnd = Math.random().toString(36).slice(2, 12);
  return `dmente_${ts}_${rnd}`;
}

async function fetchJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<{ data: T; headers: Headers }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${RESERVIT_API}${path}`, {
      ...init,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    if (!res.ok) {
      const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as {
        error?: string;
        message?: string;
        violations?: Array<{ message?: string }>;
      };
      const firstViolation = errObj.violations?.[0]?.message;
      const msg =
        firstViolation ||
        errObj.message ||
        errObj.error ||
        `Error HTTP ${res.status}`;
      throw new ReservitError(msg, res.status, errObj.error || "http_error", parsed);
    }
    return { data: parsed as T, headers: res.headers };
  } catch (err) {
    if (err instanceof ReservitError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ReservitError("Tiempo de espera agotado al consultar Reservit", 408, "timeout");
    }
    throw new ReservitError("No fue posible conectar con Reservit", 0, "network_error", err);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchResources(
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ReservitResourcesResponse> {
  const { data } = await fetchJson<ReservitResourcesResponse>(
    `/v1/public/${RESERVIT_BUSINESS}/resources`,
    { method: "GET", headers: { Accept: "application/json" } },
    timeoutMs
  );
  return data;
}

export async function fetchAvailability(
  date: string,
  service: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ReservitAvailabilityResponse> {
  const until = addDaysYmd(date, 1);
  const params = new URLSearchParams({
    service,
    from: date,
    until,
  });
  const { data } = await fetchJson<ReservitAvailabilityResponse>(
    `/v1/public/${RESERVIT_BUSINESS}/availability?${params.toString()}`,
    { method: "GET", headers: { Accept: "application/json" } },
    timeoutMs
  );
  return data;
}

export async function fetchQuote(
  service: string,
  start: string,
  durationMinutes: number,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ReservitQuote> {
  const end = addMinutesIso(start, durationMinutes);
  const params = new URLSearchParams({
    service,
    start,
    end,
  });
  const { data } = await fetchJson<ReservitQuoteResponse>(
    `/v1/public/${RESERVIT_BUSINESS}/quote?${params.toString()}`,
    { method: "GET", headers: { Accept: "application/json" } },
    timeoutMs
  );
  return data.quote;
}

export async function createPublicBooking(
  payload: ReservitBookingPayload,
  idempotencyKey = generateIdempotencyKey(),
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ReservitBookingResponse> {
  // Solo enviar campos permitidos por PUBLIC_FIELDS en reservit/src/bookings.ts
  const clean: Record<string, unknown> = {
    start: payload.start,
    end: payload.end,
    name: payload.name.trim(),
  };
  if (payload.service) clean.service = payload.service;
  else if (payload.resource) clean.resource = payload.resource;
  if (payload.resources && payload.resources.length > 0) clean.resources = payload.resources;
  if (payload.email && payload.email.trim()) clean.email = payload.email.trim();
  if (payload.phone && payload.phone.trim()) clean.phone = payload.phone.trim();
  if (payload.note && payload.note.trim()) clean.note = payload.note.trim();
  if (payload.extras && payload.extras.length > 0) clean.extras = payload.extras;

  const { data, headers } = await fetchJson<ReservitBookingResponse>(
    `/v1/public/${RESERVIT_BUSINESS}/bookings`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(clean),
    },
    timeoutMs
  );
  return {
    ...data,
    replayed: headers.get("Idempotent-Replayed") === "true",
  };
}
