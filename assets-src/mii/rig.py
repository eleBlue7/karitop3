"""Arma el "esqueleto" del Mii de Jaz a partir de la foto original (Tomodachi Life).

Uso (desde esta carpeta, con Pillow, numpy y opencv-python-headless):
    python rig.py original/miijaz.jpeg ../../public/assets/mii

Saca capas del mismo tamaño para animarlas por separado en un SVG:
  pierna-i / pierna-d  piernas (giran en la cadera)
  torso                cuerpo, con la bufanda rellenada bajo la barbilla
  brazo-i / brazo-d    brazos (giran en el hombro)
  cabeza               cabeza sin ojos, cejas ni boca (se dibujan en vectores, ver MiiFace.jsx)
  flequillo            el pelo que va delante de las cejas
  manzana              la manzana de la cabeza (rebota sola)
Todas las coordenadas del SVG (src/components/mii/rig.js) son píxeles de la foto original.
"""
import json
import sys
from collections import deque
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, outdir = Path(sys.argv[1]), Path(sys.argv[2])
OUT_H = 400  # alto de cada capa exportada

rgb = np.asarray(Image.open(src).convert("RGB"))
H, W, _ = rgb.shape
r, g, b = (rgb[..., i].astype(int) for i in range(3))
lum = (r + g + b) / 3
yy, xx = np.mgrid[0:H, 0:W]

# 1. Fondo menta conectado al borde (y la sombra del piso) -> transparente.
is_bg = (g - r > 6) & (b - r > -4)
bg = np.zeros((H, W), bool)
q = deque([(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)])
while q:
    x, y = q.popleft()
    if bg[y, x] or not is_bg[y, x]:
        continue
    bg[y, x] = True
    for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
        if 0 <= nx < W and 0 <= ny < H and not bg[ny, nx]:
            q.append((nx, ny))
# El hueco entre las piernas queda encerrado (las bastas casi se tocan): también es fondo.
bg |= is_bg & (xx > 236) & (xx < 266) & (yy > 940) & (yy < 1180)
alpha_img = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
alpha_img = alpha_img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
alpha = np.asarray(alpha_img).astype(np.float32) / 255
solid = alpha > 0.02

def poly(points):
    im = Image.new("L", (W, H), 0)
    ImageDraw.Draw(im).polygon(points, fill=255)
    return np.asarray(im) > 0

hair = (r > g + 55) & (r > b + 45) & (g < 120)
skin = (r > 200) & (g > 140) & (r > b + 50)

# 2. Partes.
apple = solid & (yy < 236) & ((g > r + 10) | (yy < 165))
# Bordes claros del pelo (antialiasing contra el fondo) también son cabeza.
near_hair = cv2.dilate(hair.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
head = solid & ~apple & ((yy < 650) | (skin & (yy < 664) & (xx > 185) & (xx < 325))
                         | (hair & (yy < 725)) | (near_hair & (lum > 150) & (yy < 725)))
# Solo la pieza grande: fuera motas sueltas de la bufanda.
n, lab, stats, _ = cv2.connectedComponentsWithStats(head.astype(np.uint8), connectivity=8)
head = np.isin(lab, [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 400])
fringe = head & hair & (yy > 300) & (yy < 452)
arm_l = solid & ~head & poly([(150, 690), (200, 700), (199, 716), (184, 808), (163, 898), (161, 958), (90, 958), (88, 918), (110, 888)])
arm_r = solid & ~head & poly([(310, 700), (360, 690), (392, 885), (412, 918), (410, 962), (342, 962), (341, 900), (323, 810), (311, 716)])
holster = (xx > 316) & (xx < 346) & (yy < 968) & (lum < 95)
legs_zone = solid & ~arm_l & ~arm_r & ~holster & (yy >= 915) & (xx > 168) & (xx < 334)
leg_l = legs_zone & (xx < 251)
leg_r = legs_zone & (xx >= 251)
torso = solid & ~apple & ~head & ~arm_l & ~arm_r & ~((leg_l | leg_r) & (yy >= 936))
# Junto al hombro el torso conserva el brazo debajo (al girar no se ve el hueco).
torso |= (arm_l | arm_r) & (yy < 800)

# 3. Cabeza sin rasgos: borra ojos, pestañas, cejas y boca y rellena con piel (inpainting).
feat = np.zeros((H, W), bool)
dark = lum < 90
feat |= dark & (xx > 112) & (xx < 246) & (yy > 424) & (yy < 512)   # ojo izquierdo
feat |= dark & (xx > 266) & (xx < 400) & (yy > 424) & (yy < 512)   # ojo derecho
feat |= dark & (xx > 198) & (xx < 310) & (yy > 570) & (yy < 615)   # boca
brow = (lum < 125) & (r - g < 70) & (r < 150)
feat |= brow & (xx > 146) & (xx < 240) & (yy > 380) & (yy < 420)
feat |= brow & (xx > 262) & (xx < 356) & (yy > 378) & (yy < 420)
feat_mask = cv2.dilate(feat.astype(np.uint8) * 255, np.ones((7, 7), np.uint8))
feat_mask[~head] = 0
head_rgb = cv2.inpaint(np.ascontiguousarray(rgb[..., ::-1]), feat_mask, 7, cv2.INPAINT_TELEA)[..., ::-1]

# 4. Bufanda debajo de la barbilla: copia hacia arriba la fila de bufanda visible.
torso_rgb = rgb.copy()
torso_alpha = alpha.copy()
fill_top, row = 612, 676
for y in range(fill_top, row):
    for x in range(186, 326):
        if solid[row, x] and alpha[row, x] > 0.5 and not torso[y, x]:
            torso_rgb[y, x] = rgb[row, x]
            torso_alpha[y, x] = 1.0
            torso[y, x] = True

# 5. Exporta.
ys, xs = np.nonzero(solid)
bx, by, bx1, by1 = xs.min() - 6, ys.min() - 6, xs.max() + 7, ys.max() + 7
scale = OUT_H / (by1 - by)
size = (round((bx1 - bx) * scale), OUT_H)
outdir.mkdir(parents=True, exist_ok=True)
soft = lambda m: np.asarray(Image.fromarray(m.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(0.6))) / 255

def save(name, mask, color=rgb, a=alpha):
    m = soft(mask) if mask.dtype == bool else mask
    rgba = np.dstack([color, (np.clip(a * m, 0, 1) * 255).astype(np.uint8)]).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA").crop((bx, by, bx1, by1)).resize(size, Image.LANCZOS)
    im.save(outdir / f"{name}.webp", "WEBP", quality=90, method=6, exact=False)

save("pierna-i", leg_l)
save("pierna-d", leg_r)
save("torso", torso, torso_rgb, torso_alpha)
save("brazo-i", arm_l)
save("brazo-d", arm_r)
save("cabeza", head, head_rgb)  # incluye el flequillo: así no queda costura
save("flequillo", fringe)
save("manzana", apple)

box = {"x": int(bx), "y": int(by), "w": int(bx1 - bx), "h": int(by1 - by)}
print(json.dumps(box))
