import { useState } from "react";

// Escritorio: íconos de las aplicaciones ordenados en columna a la izquierda.
// Como en XP: un clic selecciona y doble clic abre. En pantallas táctiles abre
// con un toque, y con teclado se abre con Enter.
export default function Desktop({ apps, onOpen }) {
  const [selected, setSelected] = useState("");

  return (
    <div
      className="desktop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) setSelected("");
      }}
    >
      <ul className="desktop-icons" aria-label="Escritorio">
        {apps.map((app) => (
          <li key={app.id}>
            <button
              type="button"
              className={`desk-icon${selected === app.id ? " is-selected" : ""}`}
              onClick={() => setSelected(app.id)}
              onDoubleClick={() => onOpen(app.id)}
              onPointerUp={(e) => {
                if (e.pointerType === "touch") onOpen(app.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onOpen(app.id);
                }
              }}
              onBlur={() => setSelected((s) => (s === app.id ? "" : s))}
              title={`Abrir ${app.label}`}
            >
              <span className="desk-icon-art" aria-hidden="true">{app.icon}</span>
              <span className="desk-icon-label">{app.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
