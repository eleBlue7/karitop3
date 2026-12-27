import { useEffect, useState } from "react";

// Escritorio: íconos de las aplicaciones ordenados en columna a la izquierda.
// Como en XP: un clic selecciona y doble clic abre. En pantallas táctiles abre
// con un toque, y con teclado se abre con Enter.
export default function Desktop({ apps, onOpen }) {
  const [selected, setSelected] = useState("");

  // Como en XP: un clic en cualquier parte fuera de un ícono (fondo, ventana, barra)
  // quita la selección. Va en el documento porque la lista de íconos cubre todo el
  // escritorio y en Safari los botones no reciben foco al hacer clic.
  useEffect(() => {
    if (!selected) return;
    const onDown = (e) => {
      if (e.target.closest?.(".desk-icon")) return;
      setSelected("");
      if (document.activeElement?.classList?.contains("desk-icon")) document.activeElement.blur();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [selected]);

  return (
    <div className="desktop">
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
              <span className="desk-icon-art" aria-hidden="true" style={app.iconBg ? { "--icon-bg": app.iconBg } : undefined}>
                {app.icon}
              </span>
              <span className="desk-icon-label">{app.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
