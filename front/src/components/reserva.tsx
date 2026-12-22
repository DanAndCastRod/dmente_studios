"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { INSTAGRAM_MENSAJE, INSTAGRAM_USUARIO } from "@/lib/contacto";
import {
  createPublicBooking,
  fetchAvailability,
  fetchQuote,
  fetchResources,
  generateIdempotencyKey,
  ReservitError,
  type ReservitFreeRange,
  type ReservitPublicBooking,
  type ReservitQuote,
  type ReservitService,
} from "@/lib/reservit";

const FALLBACK_PRICE = 30000;
const OPEN = 8;
const CLOSE = 22;
const BUILD_DAY = "2026-10-17";

interface ServiceOption {
  code: string;
  name: string;
  pricePerHour: number;
  minMinutes: number;
  stepMinutes: number;
  maxMinutes: number | null;
}

const FALLBACK_SERVICES: ServiceOption[] = [
  {
    code: "ensayo",
    name: "Bloque de Ensayo",
    pricePerHour: 30000,
    minMinutes: 60,
    stepMinutes: 60,
    maxMinutes: 480,
  },
  {
    code: "grabacion-sala-a",
    name: "Grabación",
    pricePerHour: 45000,
    minMinutes: 120,
    stepMinutes: 60,
    maxMinutes: 480,
  },
  {
    code: "mezcla-sala-a",
    name: "Mezcla",
    pricePerHour: 45000,
    minMinutes: 120,
    stepMinutes: 60,
    maxMinutes: 480,
  },
];

const dayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const noSubscribe = () => () => undefined;
const SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const LONG = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const fmt = (n: number) => "$" + Math.round(n).toLocaleString("es-CO");

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function toBogotaIso(ymd: string, hour: number): string {
  const hh = String(hour).padStart(2, "0");
  return `${ymd}T${hh}:00:00-05:00`;
}

function busyFallbackFor(d: Date): Set<number> {
  const s = d.getDate();
  return new Set([10 + (s % 3), 11 + (s % 3), 16 + (s % 2), 17 + (s % 2), s % 4 === 0 ? 20 : -1]);
}

function freeHoursFromRanges(ymd: string, freeRanges: ReservitFreeRange[]): Set<number> {
  const free = new Set<number>();
  for (let h = OPEN; h < CLOSE; h++) {
    const slotStart = Date.parse(toBogotaIso(ymd, h));
    const slotEnd = Date.parse(toBogotaIso(ymd, h + 1));
    const fits = freeRanges.some((r) => {
      const rs = Date.parse(r.start);
      const re = Date.parse(r.end);
      return !Number.isNaN(rs) && !Number.isNaN(re) && rs <= slotStart && re >= slotEnd;
    });
    if (fits) free.add(h);
  }
  return free;
}

function mapService(s: ReservitService): ServiceOption {
  const pricePerHour =
    s.price_per_hour_cents !== null ? Math.round(s.price_per_hour_cents / 100) : FALLBACK_PRICE;
  return {
    code: s.code,
    name: s.name,
    pricePerHour,
    minMinutes: s.duration.min_minutes,
    stepMinutes: s.duration.step_minutes,
    maxMinutes: s.duration.max_minutes,
  };
}

export function Reserva() {
  const [services, setServices] = useState<ServiceOption[]>(FALLBACK_SERVICES);
  const [serviceCode, setServiceCode] = useState<string>(FALLBACK_SERVICES[0].code);
  const [resourcesReady, setResourcesReady] = useState(false);
  const [day, setDay] = useState(0);
  const [start, setStart] = useState<number | null>(null);
  const [end, setEnd] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  // Estado de conexion en vivo con Reservit
  const [apiMode, setApiMode] = useState<"loading" | "live" | "fallback">("loading");
  const [liveFreeHours, setLiveFreeHours] = useState<Set<number> | null>(null);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [quote, setQuote] = useState<ReservitQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);

  // Formulario de solicitud directa (solo cuando Reservit esta en vivo)
  const [holderName, setHolderName] = useState("");
  const [holderContact, setHolderContact] = useState("");
  const [holderNote, setHolderNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    booking: ReservitPublicBooking;
    clientUrl: string | null;
  } | null>(null);
  const [idemKey, setIdemKey] = useState<string>(() => generateIdempotencyKey());

  const today = useSyncExternalStore(noSubscribe, dayKey, () => BUILD_DAY);

  const days = useMemo(() => {
    const [y, m, d0] = today.split("-").map(Number);
    return Array.from({ length: 7 }, (_, i) => new Date(y, m, d0 + i));
  }, [today]);

  const date = days[day];
  const dateYmd = useMemo(() => toYmd(date), [date]);
  const activeService = useMemo(
    () => services.find((s) => s.code === serviceCode) || services[0],
    [services, serviceCode]
  );

  // 1. Cargar catalogo de servicios de Reservit al montar
  useEffect(() => {
    let cancelled = false;
    fetchResources()
      .then((res) => {
        if (cancelled) return;
        const visible = res.services.filter((s) => s.active && s.web_visible);
        if (visible.length > 0) {
          const mapped = visible.map(mapService);
          setServices(mapped);
          setServiceCode((prev) =>
            mapped.some((m) => m.code === prev) ? prev : mapped[0].code
          );
          setResourcesReady(true);
        } else {
          setApiMode("fallback");
          setLiveFreeHours(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApiMode("fallback");
          setLiveFreeHours(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Consultar disponibilidad real al cambiar fecha o servicio (solo tras resolver catalogo)
  useEffect(() => {
    if (!resourcesReady) return;
    let cancelled = false;
    setLoadingAvail(true);
    fetchAvailability(dateYmd, serviceCode)
      .then((res) => {
        if (cancelled) return;
        setLiveFreeHours(freeHoursFromRanges(dateYmd, res.free));
        setApiMode("live");
      })
      .catch(() => {
        if (cancelled) return;
        setLiveFreeHours(null);
        setApiMode("fallback");
      })
      .finally(() => {
        if (!cancelled) setLoadingAvail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dateYmd, resourcesReady, serviceCode]);

  const fallbackBusy = useMemo(() => busyFallbackFor(date), [date]);
  const isHourTaken = (h: number) => {
    if (apiMode === "live" && liveFreeHours !== null) {
      return !liveFreeHours.has(h);
    }
    return fallbackBusy.has(h);
  };

  const last = start === null ? null : (end ?? start) + 1;
  const hours = start === null || last === null ? 0 : last - start;
  const durationMinutes = hours * 60;
  const ready = hours > 0;

  // 3. Consultar cotizacion real al elegir tramo
  useEffect(() => {
    if (!ready || start === null || apiMode !== "live") {
      setQuote(null);
      setLoadingQuote(false);
      return;
    }
    let cancelled = false;
    setLoadingQuote(true);
    fetchQuote(serviceCode, toBogotaIso(dateYmd, start), durationMinutes)
      .then((q) => {
        if (!cancelled) setQuote(q);
      })
      .catch(() => {
        if (!cancelled) setQuote(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingQuote(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, dateYmd, durationMinutes, ready, serviceCode, start]);

  const pick = (h: number) => {
    setCopied(false);
    setSubmitError(null);
    setConfirmed(null);
    setIdemKey(generateIdempotencyKey());

    if (start === null || end !== null || h < start) {
      setStart(h);
      setEnd(null);
      return;
    }
    for (let k = start; k <= h; k++) {
      if (isHourTaken(k)) {
        setStart(h);
        setEnd(null);
        return;
      }
    }
    setEnd(h);
  };

  const estimatedTotal = ready
    ? quote && quote.total_cents !== null
      ? Math.round(quote.total_cents / 100)
      : hours * activeService.pricePerHour
    : activeService.pricePerHour;

  const depositAmount =
    quote && quote.deposit_cents !== null && quote.deposit_cents > 0
      ? Math.round(quote.deposit_cents / 100)
      : null;

  const dateText = `${LONG[date.getDay()]} ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
  const message = ready
    ? `Hola, quiero reservar ${activeService.name} el ${dateText.toLowerCase()} de ${start}:00 a ${last}:00 (${hours} ${hours === 1 ? "hora" : "horas"}, ${fmt(estimatedTotal)}).`
    : "";

  const handleDirectBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || start === null || last === null || submitting) return;

    const cleanName = holderName.trim();
    const cleanContact = holderContact.trim();
    if (!cleanName) {
      setSubmitError("Ingresa tu nombre o el de tu banda.");
      return;
    }
    if (!cleanContact) {
      setSubmitError("Ingresa un correo o un telefono de contacto.");
      return;
    }

    const isEmail = cleanContact.includes("@");
    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await createPublicBooking(
        {
          service: serviceCode,
          start: toBogotaIso(dateYmd, start),
          end: toBogotaIso(dateYmd, last),
          name: cleanName,
          email: isEmail ? cleanContact : undefined,
          phone: isEmail ? undefined : cleanContact,
          note: holderNote.trim() || undefined,
        },
        idemKey
      );
      const clientUrl = res.client_url || res.booking.client_url || null;
      setConfirmed({ booking: res.booking, clientUrl });
      setIdemKey(generateIdempotencyKey());
    } catch (err) {
      if (err instanceof ReservitError) {
        if (err.status === 409) {
          setSubmitError("Ese horario se ocupo recien. Elige otro tramo libre.");
        } else if (err.status === 0 || err.status === 408) {
          setApiMode("fallback");
          setSubmitError("Sin respuesta de Reservit. Puedes confirmar directo por mensaje.");
        } else {
          setSubmitError(err.message);
        }
      } else {
        setSubmitError("No fue posible enviar la solicitud. Intenta por mensaje directo.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="book">
      <aside className="stub" aria-label="Tu reserva">
        <div className="book__status" role="status" aria-live="polite">
          <span
            className={`book__dot${apiMode === "live" ? " is-live" : ""}`}
            aria-hidden="true"
          />
          <span>
            {apiMode === "live"
              ? "Disponibilidad en vivo · Reservit"
              : apiMode === "loading"
                ? "Consultando Reservit..."
                : "Consulta directa por WhatsApp"}
          </span>
        </div>

        <p className="stub__lab">{activeService.name} · Sala A</p>
        <p className="stub__price">
          <NumberTicker
            value={estimatedTotal}
            startValue={activeService.pricePerHour}
            prefix="$"
            aria-hidden="true"
          />
          <span className="sr-only">
            {ready
              ? `Total: ${fmt(estimatedTotal)}`
              : `${fmt(activeService.pricePerHour)} la hora`}
          </span>
        </p>
        <p className="stub__unit">
          {ready
            ? loadingQuote
              ? "Cotizando en Reservit..."
              : depositAmount !== null
                ? `Total · Depósito ${fmt(depositAmount)}`
                : "Total de la reserva"
            : "La hora, en la Sala A"}
        </p>
        <p className="stub__when" aria-live="polite">
          <strong>{dateText}</strong>
          <span>
            {ready
              ? `${start}:00 a ${last}:00 · ${hours} ${hours === 1 ? "hora" : "horas"}`
              : "Elige la primera hora."}
          </span>
        </p>
        <ul className="stub__lines">
          <li>Batería, backline y monitoreo incluidos</li>
          <li>
            {apiMode === "live"
              ? "Cupos en tiempo real sincronizados con Reservit (URiT)"
              : "Si la agenda en vivo no responde, confirmamos tu bloque por mensaje directo"}
          </li>
        </ul>

        {confirmed ? (
          <div className="stub__ok" role="status">
            <p className="stub__ok-title">Solicitud registrada</p>
            <p className="stub__ok-code">
              Código: <strong>{confirmed.booking.id}</strong>
            </p>
            <p className="stub__note">
              Estado: {confirmed.booking.status}. El estudio confirmara tu bloque en breve.
            </p>
            {confirmed.clientUrl ? (
              <a
                className="btn stub__go"
                href={confirmed.clientUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Abrir zona de clientes</span>
              </a>
            ) : null}
          </div>
        ) : apiMode === "live" ? (
          <form className="stub__form" onSubmit={handleDirectBooking} noValidate>
            <label className="stub__field">
              <span>Nombre o banda</span>
              <input
                type="text"
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                placeholder="Ej. Banda Los Ruidos"
                maxLength={120}
                required
              />
            </label>
            <label className="stub__field">
              <span>Correo o teléfono</span>
              <input
                type="text"
                value={holderContact}
                onChange={(e) => setHolderContact(e.target.value)}
                placeholder="correo@ejemplo.com o +57 300..."
                maxLength={120}
                required
              />
            </label>
            <label className="stub__field">
              <span>Nota (opcional)</span>
              <input
                type="text"
                value={holderNote}
                onChange={(e) => setHolderNote(e.target.value)}
                placeholder="Backline extra, grabación, etc."
                maxLength={240}
              />
            </label>
            {submitError ? (
              <p className="stub__err" role="alert">
                {submitError}
              </p>
            ) : null}
            <button
              type="submit"
              className="btn stub__go"
              disabled={!ready || submitting}
              aria-disabled={!ready || submitting}
            >
              <span>{submitting ? "Enviando..." : "Confirmar solicitud"}</span>
            </button>
            <p className="stub__note">
              También puedes escribir por{" "}
              <a
                className="d-ln"
                href={INSTAGRAM_MENSAJE}
                target="_blank"
                rel="noopener noreferrer"
              >
                @{INSTAGRAM_USUARIO}
              </a>
              .
            </p>
          </form>
        ) : (
          <>
            <a
              className="btn stub__go"
              href={INSTAGRAM_MENSAJE}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!ready}
              tabIndex={ready ? 0 : -1}
              onClick={(e) => {
                if (!ready) {
                  e.preventDefault();
                  return;
                }
                navigator.clipboard?.writeText(message).then(
                  () => setCopied(true),
                  () => undefined
                );
              }}
            >
              <span>Reservar por mensaje</span>
            </a>
            <p className="stub__note" role="status">
              {copied
                ? `Copiamos tu reserva: pégala en el mensaje a @${INSTAGRAM_USUARIO}.`
                : `Se abre el chat de @${INSTAGRAM_USUARIO} con tu día y tus horas copiados.`}
            </p>
          </>
        )}
      </aside>

      <div className="book__days">
        <p className="book__label" id="serv-l">
          El servicio
        </p>
        <div className="book__services" role="group" aria-labelledby="serv-l">
          {services.map((s) => (
            <button
              key={s.code}
              type="button"
              className="day book__service"
              aria-pressed={s.code === serviceCode}
              onClick={() => {
                setServiceCode(s.code);
                setStart(null);
                setEnd(null);
                setQuote(null);
                setConfirmed(null);
                setSubmitError(null);
              }}
            >
              <span>{fmt(s.pricePerHour)}/h</span>
              <b>{s.name}</b>
            </button>
          ))}
        </div>

        <p className="book__label book__label--spaced" id="dia-l">
          El día
        </p>
        <div className="days" role="group" aria-labelledby="dia-l">
          {days.map((d, i) => (
            <button
              key={i}
              type="button"
              className="day"
              aria-pressed={i === day}
              onClick={() => {
                setDay(i);
                setStart(null);
                setEnd(null);
                setQuote(null);
                setCopied(false);
                setConfirmed(null);
                setSubmitError(null);
              }}
            >
              <span>{i === 0 ? "Hoy" : SHORT[d.getDay()]}</span>
              <b>{d.getDate()}</b>
              <span className="sr-only">
                , {`${LONG[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`}
              </span>
            </button>
          ))}
        </div>
        <p className="book__hint">
          {apiMode === "live"
            ? loadingAvail
              ? "Actualizando tramos libres en Reservit..."
              : "Toca la hora de llegada y la hora de salida. Disponibilidad real de Reservit."
            : "Toca la hora en que llegas y la hora en que te vas. Horario referencial."}
        </p>
      </div>

      <div className="book__hours">
        <p className="book__label" id="horas-l">
          Las horas · {dateText.toLowerCase()}
        </p>
        <div className="slots" role="group" aria-labelledby="horas-l">
          {Array.from({ length: CLOSE - OPEN }, (_, k) => {
            const h = OPEN + k;
            const taken = isHourTaken(h);
            const sel = start !== null && h >= start && h <= (end ?? start);
            return (
              <button
                key={h}
                type="button"
                className="slot"
                disabled={taken}
                aria-pressed={sel}
                aria-label={`${h}:00, ${taken ? "ocupada" : sel ? "elegida" : "libre"}`}
                onClick={() => pick(h)}
              >
                <span>{h}:00</span>
                <small>{taken ? "ocupada" : sel ? "tuya" : "libre"}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
