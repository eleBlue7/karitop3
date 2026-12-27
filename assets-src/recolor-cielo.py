import sys
import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32) / 255.0
H, W, _ = im.shape
r, g, b = im[..., 0], im[..., 1], im[..., 2]
mx, mn = im.max(-1), im.min(-1)
v = mx
s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
d = np.maximum(mx - mn, 1e-6)
h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
lum = 0.2126 * r + 0.7152 * g + 0.0722 * b

def smooth(x, a, b_):
    t = np.clip((x - a) / (b_ - a), 0, 1)
    return t * t * (3 - 2 * t)

# Peso "cielo azul": tono cerca de 215°, con saturación.
hue_w = 1 - smooth(np.abs(h - 215), 30, 55)
blue_w = hue_w * smooth(s, 0.02, 0.10)  # incluye bordes de nubes apenas azulados
# Peso "nube": poco saturada y clara, que no sea pasto.
not_green = 1 - (1 - smooth(np.abs(h - 95), 35, 60)) * smooth(s, 0.15, 0.3)
cloud_w = (1 - smooth(s, 0.08, 0.3)) * smooth(v, 0.6, 0.9) * not_green * 0.55
w = np.clip(np.maximum(blue_w, cloud_w), 0, 1)[..., None]

# Paleta rosa onírica según la luminosidad del píxel.
stops = np.array([0.0, 0.30, 0.50, 0.68, 0.85, 1.0])
cols = np.array([
    [0x5a, 0x2a, 0x6e],  # oscuro: ciruela
    [0x9b, 0x4f, 0xa8],  # orquídea
    [0xd9, 0x6f, 0xb8],  # rosa intenso
    [0xf2, 0x9c, 0xc8],  # rosa
    [0xfb, 0xc8, 0xdf],  # rosa pastel
    [0xff, 0xf1, 0xf7],  # casi blanco rosado
], dtype=np.float32) / 255.0
L = np.clip(lum * 1.08 + 0.04, 0, 1)
pink = np.stack([np.interp(L, stops, cols[:, c]) for c in range(3)], -1)

# Degradé vertical: lavanda arriba, durazno cerca del horizonte.
y = (np.arange(H, dtype=np.float32) / H)[:, None, None]
lavender = np.array([0.66, 0.55, 0.92], np.float32)
peach = np.array([1.0, 0.78, 0.80], np.float32)
top_mix = np.clip(1 - y / 0.5, 0, 1) * 0.42
bot_mix = smooth(y, 0.35, 0.58) * 0.22
pink = pink * (1 - top_mix) + lavender * top_mix * (0.6 + 0.4 * L[..., None])
pink = pink * (1 - bot_mix) + peach * bot_mix

# Cerros lejanos (oscuros, junto al horizonte): lavanda apagado, como neblina.
band = smooth(y[..., 0], 0.545, 0.585)
dark = 1 - smooth(L, 0.45, 0.68)
mtn = (band * dark)[..., None]
haze = np.array([0.72, 0.62, 0.80], np.float32)
pink = pink * (1 - mtn) + haze * (0.75 + 0.35 * L[..., None]) * mtn
# Un poco más pastel en general.
pink = pink * 0.92 + 0.08

out = im * (1 - w) + pink * w
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(dst)
print("ok", W, H)
