// Aplicaciones del mini sistema. Para agregar una nueva:
// 1) suma aquí su id, nombres e ícono;
// 2) crea su componente en src/apps/ y regístralo en APP_COMPONENTS de App.jsx.
// "startOnly": no aparece en el escritorio, solo en el menú inicio.
// "iconBg" (opcional): fondo propio del cuadrito del ícono; si no, usa el degradado lila.
export const APPS = [
  {
    id: "descargador",
    title: "Karitop3 · Descargador", // barra de título y barra de tareas
    label: "Descargador MP3", // nombre bajo el ícono del escritorio
    subtitle: "Descargador de música", // descripción en el menú inicio
    icon: "K",
  },
  {
    id: "reproductor",
    title: "Reproductor · Karitop3",
    label: "Reproductor",
    subtitle: "Música con visualizaciones",
    icon: "♫",
  },
  {
    id: "musica",
    title: "Mi música",
    label: "Mi música",
    subtitle: "Las canciones de este aparato",
    icon: "♪",
    iconBg: "linear-gradient(140deg, #ffd6ec, #f472b6 50%, #9d4edd)",
  },
  {
    id: "escrito",
    title: "Fragmento · ele ✧",
    label: "LÉEME ✧",
    subtitle: "?",
    icon: "L", // L gótica, como la de Death Note
    iconBg: "linear-gradient(140deg, #a5b4fc, #4f46e5 55%, #1e1b4b)", // índigo, como la ventana
  },
];

export const SYSTEM_APPS = [
  {
    id: "configuracion",
    title: "Propiedades de pantalla",
    label: "Configuración",
    subtitle: "Cambiar el fondo de pantalla",
    icon: "⚙",
    startOnly: true,
  },
];

export const ALL_APPS = [...APPS, ...SYSTEM_APPS];

export const getApp = (id) => ALL_APPS.find((a) => a.id === id);
