"use client";

import { useEffect, useState } from "react";

const LINKS = [
  { href: "#sala", label: "La sala" },
  { href: "#estudio", label: "El estudio" },
  { href: "#equipo", label: "Equipo" },
  { href: "#reservar", label: "Reservas" },
] as const;

export function NavMovil() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const nav = document.querySelector(".d-nav");
    nav?.classList.toggle("is-open", open);
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 900) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  return (
    <div className="d-nav__mov">
      <button
        type="button"
        className="d-nav__toggle"
        aria-expanded={open}
        aria-controls="d-nav-drawer"
        aria-label={open ? "Cerrar menú de secciones" : "Abrir menú de secciones"}
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="square"
          aria-hidden="true"
        >
          {open ? (
            <>
              <line x1="5" y1="5" x2="19" y2="19" />
              <line x1="19" y1="5" x2="5" y2="19" />
            </>
          ) : (
            <>
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </>
          )}
        </svg>
        <span>Menú</span>
      </button>

      <div id="d-nav-drawer" className="d-nav__drawer" hidden={!open}>
        {LINKS.map((item) => (
          <a key={item.href} href={item.href} onClick={() => setOpen(false)}>
            <span>{item.label}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="13 6 19 12 13 18" />
            </svg>
          </a>
        ))}
      </div>
    </div>
  );
}
