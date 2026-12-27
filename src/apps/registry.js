// Aplicaciones del mini sistema. Para agregar una nueva:
// 1) suma aquí su id, nombres e ícono;
// 2) crea su componente en src/apps/ y regístralo en APP_COMPONENTS de App.jsx.
export const APPS = [
  {
    id: "descargador",
    title: "Karitop3 · Descargador", // barra de título y barra de tareas
    label: "Descargador MP3", // nombre bajo el ícono del escritorio
    subtitle: "Descargador de música", // descripción en el menú inicio
    icon: "音",
  },
];

export const getApp = (id) => APPS.find((a) => a.id === id);
