# Backend de Karitop3 en un PC con Linux

El frontend sigue en Netlify. Este PC corre el backend las 24 horas y lo publica
en una URL fija con Tailscale Funnel, que es gratis y no necesita dominio.
Probado para Zorin OS y Ubuntu (apt). También sirve en Omarchy o Arch (pacman).

## 0. Preparar el notebook

- Déjalo **siempre enchufado** y, si puedes, con cable de red.
  La batería sirve de respaldo en cortes cortos de luz.
- **BIOS:** si tiene la opción "Restore on AC Power Loss" o "Power On with AC",
  actívala para que se prenda solo cuando vuelva la luz.
- **Escritorio XFCE (Zorin Lite):** abre Configuración > Administrador de energía.
  En "Al cerrar la tapa" elige "Apagar pantalla" y desactiva la suspensión por
  inactividad, tanto con batería como enchufado. El script ya bloquea la
  suspensión del sistema, pero así XFCE no intenta suspender ni muestra avisos.
- **Si cifraste el disco al instalar**, el PC pide la contraseña en cada
  arranque y el backend no parte hasta que alguien la escriba.

## 1. Bajar el proyecto

```bash
sudo apt install -y git
git clone https://github.com/eleBlue7/karitop3.git
cd karitop3/deploy/linux
```

## 2. Instalar

Cambia la URL por la de tu sitio en Netlify:

```bash
./setup.sh https://TU-SITIO.netlify.app
```

El script instala Node 22, ffmpeg, deno, yt-dlp y Tailscale. También crea el
servicio `karitop3`, que arranca solo al prender el PC, y desactiva la
suspensión, incluso con la tapa cerrada. Pide tu contraseña de sudo.

## 3. Cookies de YouTube

En un servidor no hay sesión de navegador abierta, así que el backend usa un
archivo de cookies. Usa una cuenta de Google secundaria, por si YouTube la marca.

1. Abre Firefox, inicia sesión en YouTube con esa cuenta y **cierra Firefox**.
2. Exporta las cookies:

```bash
yt-dlp --cookies-from-browser firefox --cookies ~/cookies.txt \
  --skip-download "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
sudo install -o karitop3 -g karitop3 -m 600 ~/cookies.txt /var/lib/karitop3/cookies.txt
rm ~/cookies.txt
sudo systemctl restart karitop3
```

Si usas Chrome, cambia `firefox` por `chrome`. En Omarchy, usa `chromium`.
Si algún día la app dice "YouTube pidió verificación", repite este paso.

## 4. URL pública fija con Tailscale Funnel

```bash
sudo tailscale up                 # abre un enlace para entrar a tu cuenta Tailscale
sudo tailscale funnel --bg 3001   # la primera vez te da un enlace para activar Funnel
tailscale funnel status           # muestra la URL: https://NOMBRE.TU-RED.ts.net
```

Esa URL no cambia y sobrevive a los reinicios. Pruébala desde el celular:
`https://NOMBRE.TU-RED.ts.net/api/health` debe responder `{"ok":true}`.

## 5. Apuntar Netlify a la nueva URL (una sola vez)

En Netlify, en Site configuration > Environment variables, pon
`VITE_API_URL=https://NOMBRE.TU-RED.ts.net` y vuelve a publicar el sitio.
Actualiza también `.env.production` en el repo para que no se pierda.
Desde ahí ya puedes apagar cloudflared en tu Mac.

## 6. Brawl Stars (tarjeta bajo la firma)

La clave de la API de Brawl Stars solo funciona desde las IP que registras al crearla.
Como la IP de la casa puede cambiar, el backend consulta a través del proxy de RoyaleAPI,
que tiene una IP fija.

1. Entra a https://developer.brawlstars.com, crea una cuenta y una clave nueva (*Create New Key*).
   En **Allowed IP Addresses** pon: `45.79.218.79` (la IP del proxy de RoyaleAPI).
2. En el notebook, agrega la clave y el tag de la cuenta (sin #) al archivo de configuración:

   ```bash
   sudo nano /etc/karitop3.env
   ```

   ```
   BRAWL_API_KEY=pega_aquí_la_clave
   BRAWL_TAG=RLGYGUQ9V
   ```

3. Actualiza el código y reinicia:

   ```bash
   cd ~/karitop3 && git pull
   sudo install -m 644 server.js /opt/karitop3/server.js
   sudo systemctl restart karitop3
   curl -s http://127.0.0.1:3001/api/brawl | head -c 300
   ```

   Si responde con el nombre y los trofeos, la tarjeta aparece sola en la página.
   El log de arranque (`journalctl -u karitop3 -n 20`) dice `Brawl Stars: #RLGYGUQ9V` si quedó configurado.

La clave nunca llega al navegador: solo vive en `/etc/karitop3.env`.

## Comandos útiles

```bash
systemctl status karitop3           # ¿está corriendo?
journalctl -u karitop3 -f           # ver los logs en vivo
sudo systemctl restart karitop3     # reiniciar
curl http://localhost:3001/api/health
sudo nano /etc/karitop3.env         # cambiar puerto, origen o cookies
```

Para actualizar el backend después de un cambio en `server.js`:

```bash
cd ~/karitop3 && git pull
sudo install -m 644 server.js /opt/karitop3/server.js
sudo systemctl restart karitop3
```

yt-dlp se actualiza solo todos los días. Zorin instala las actualizaciones de
seguridad por su cuenta. Prueba la app después de reiniciar el notebook la
primera vez, para confirmar que todo arranca solo.
