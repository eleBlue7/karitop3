// Lee las etiquetas de una canción (título, artista, álbum y portada) sin librerías.
// Entiende ID3v2.2/2.3/2.4 (casi todos los MP3, incluidos los del Descargador) e ID3v1.
// Si no hay etiquetas, adivina con el nombre del archivo ("Artista - Título.mp3").
const MAX_TAG = 8 * 1024 * 1024;

const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");

function syncsafe(b, o) {
  return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
}

// Quita el "unsynchronisation" (FF 00 -> FF) de las etiquetas viejas que lo usan.
function unsync(b) {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, j);
}

function utf16(b, littleEndian) {
  let s = "";
  for (let i = 0; i + 1 < b.length; i += 2) {
    const c = littleEndian ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1];
    s += String.fromCharCode(c);
  }
  return s;
}

function decode(enc, b) {
  if (enc === 0) return latin1.decode(b);
  if (enc === 3) return utf8.decode(b);
  if (enc === 2) return utf16(b, false);
  // 1: UTF-16 con BOM
  if (b[0] === 0xff && b[1] === 0xfe) return utf16(b.subarray(2), true);
  if (b[0] === 0xfe && b[1] === 0xff) return utf16(b.subarray(2), false);
  return utf16(b, true);
}

function text(frame) {
  const s = decode(frame[0], frame.subarray(1));
  // En 2.4 varios valores van separados por \0: se muestran con " / ".
  return s.split("\0").map((x) => x.trim()).filter(Boolean).join(" / ");
}

// Busca el final de un texto terminado en \0 (o \0\0 en UTF-16).
function terminator(b, from, enc) {
  const wide = enc === 1 || enc === 2;
  const step = wide ? 2 : 1;
  for (let i = from; i < b.length; i += step) {
    if (b[i] === 0 && (!wide || b[i + 1] === 0)) return [i, i + step];
  }
  return [b.length, b.length];
}

function picture(frame, v22) {
  const enc = frame[0];
  let i = 1;
  let mime;
  if (v22) {
    const fmt = latin1.decode(frame.subarray(1, 4)).toLowerCase();
    mime = fmt === "png" ? "image/png" : "image/jpeg";
    i = 4;
  } else {
    const [end, next] = terminator(frame, 1, 0);
    mime = latin1.decode(frame.subarray(1, end)).toLowerCase() || "image/jpeg";
    if (!mime.includes("/")) mime = `image/${mime === "jpg" ? "jpeg" : mime}`;
    i = next;
  }
  const type = frame[i];
  i += 1;
  const [, after] = terminator(frame, i, enc);
  const data = frame.subarray(after);
  if (!data.length) return null;
  return { type, blob: new Blob([data], { type: mime }) };
}

function parseV2(head, body) {
  const ver = head[3];
  const flags = head[5];
  let b = body;
  if (flags & 0x80 && ver < 4) b = unsync(b);
  let pos = 0;
  if (flags & 0x40) {
    // Encabezado extendido: se salta.
    pos = ver === 4 ? syncsafe(b, 0) : ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) + 4;
  }
  const v22 = ver === 2;
  const idLen = v22 ? 3 : 4;
  const headLen = v22 ? 6 : 10;
  const tags = {};
  let cover = null;
  while (pos + headLen <= b.length) {
    const id = latin1.decode(b.subarray(pos, pos + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break; // relleno
    let size;
    if (v22) size = (b[pos + 3] << 16) | (b[pos + 4] << 8) | b[pos + 5];
    else if (ver === 4) size = syncsafe(b, pos + 4);
    else size = ((b[pos + 4] << 24) | (b[pos + 5] << 16) | (b[pos + 6] << 8) | b[pos + 7]) >>> 0;
    const fflags = v22 ? 0 : b[pos + 9];
    pos += headLen;
    if (size <= 0 || pos + size > b.length) break;
    let frame = b.subarray(pos, pos + size);
    pos += size;
    if (ver === 4) {
      if (fflags & 0x0c) continue; // comprimido o cifrado: no vale la pena
      if (fflags & 0x01) frame = frame.subarray(4); // largo de datos
      if (fflags & 0x02) frame = unsync(frame);
    }
    try {
      if (id === "TIT2" || id === "TT2") tags.title = text(frame);
      else if (id === "TPE1" || id === "TP1") tags.artist = text(frame);
      else if (id === "TALB" || id === "TAL") tags.album = text(frame);
      else if ((id === "TPE2" || id === "TP2") && !tags.albumArtist) tags.albumArtist = text(frame);
      else if (id === "APIC" || id === "PIC") {
        const pic = picture(frame, v22);
        // Prefiere la portada frontal (tipo 3); si no, la primera.
        if (pic && (!cover || (pic.type === 3 && cover.type !== 3))) cover = pic;
      }
    } catch { /* un cuadro roto no arruina el resto */ }
  }
  if (cover) tags.cover = cover.blob;
  return tags;
}

async function parseV1(file) {
  if (file.size < 128) return {};
  const b = new Uint8Array(await file.slice(file.size - 128).arrayBuffer());
  if (latin1.decode(b.subarray(0, 3)) !== "TAG") return {};
  const field = (from, len) => latin1.decode(b.subarray(from, from + len)).replace(/\0.*$/, "").trim();
  return { title: field(3, 30), artist: field(33, 30), album: field(63, 30) };
}

// "01 - Artista - Canción (Official Video).mp3" -> { artist, title }
export function fromFilename(name) {
  let base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_/g, " ").trim();
  base = base.replace(/^\d{1,3}\s*[-.)]\s*/, "");
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim() };
  return { title: base };
}

export async function readTags(file) {
  let tags = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33 && head[3] >= 2 && head[3] <= 4) {
      const size = syncsafe(head, 6);
      if (size > 0 && size < MAX_TAG) {
        const body = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
        tags = parseV2(head, body);
      }
    }
    if (!tags.title && /\.mp3$/i.test(file.name || "")) {
      const v1 = await parseV1(file);
      tags = { ...v1, ...Object.fromEntries(Object.entries(tags).filter(([, v]) => v)) };
    }
  } catch { /* sin etiquetas */ }
  const guess = fromFilename(file.name || "");
  return {
    title: tags.title || guess.title || "Sin título",
    artist: tags.artist || tags.albumArtist || guess.artist || "",
    album: tags.album || "",
    cover: tags.cover || null,
  };
}

// Achica la portada a un cuadrado chico (pesa poco y carga rápido en la lista).
export async function shrinkCover(blob, size = 240) {
  if (!blob) return null;
  try {
    const bmp = await createImageBitmap(blob);
    const s = Math.min(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(size, s);
    canvas.getContext("2d").drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const out = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return out || blob;
  } catch {
    return blob.size < 400_000 ? blob : null;
  }
}

// Lee las etiquetas de un MP3 del servidor pidiendo solo el comienzo del archivo
// (ahí van título, artista y portada): no hace falta bajar la canción entera.
export async function readRemoteTags(url, name = "cancion.mp3", max = 768 * 1024) {
  const res = await fetch(url, { headers: { Range: `bytes=0-${max - 1}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const chunks = [];
  let got = 0;
  const reader = res.body?.getReader?.();
  if (reader) {
    // Si el servidor ignora el Range, se corta al llegar al máximo.
    while (got < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
    }
    reader.cancel().catch(() => {});
  } else {
    chunks.push(new Uint8Array(await res.arrayBuffer()));
  }
  const tags = await readTags(new File(chunks, name, { type: "audio/mpeg" }));
  return { ...tags, cover: await shrinkCover(tags.cover, 200) };
}
