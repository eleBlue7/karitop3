# Optimiza los fondos de pantalla para la web.
# Pon el original aquí (assets-src/fondos/) y corre:  python assets-src/fondos/procesar.py
# Genera public/assets/fondos/<nombre>.webp (máx. 1920 px) y la miniatura en mini/.
# Después suma el fondo en src/lib/wallpapers.js.
from PIL import Image
from pathlib import Path

SRC = Path(__file__).parent
OUT = SRC.parent.parent / "public" / "assets" / "fondos"
(OUT / "mini").mkdir(parents=True, exist_ok=True)

for f in sorted(SRC.iterdir()):
    if f.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
        continue
    im = Image.open(f).convert("RGB")
    big = im.copy()
    big.thumbnail((1920, 1920), Image.LANCZOS)
    big.save(OUT / f"{f.stem}.webp", quality=84, method=6)
    mini = im.copy()
    mini.thumbnail((240, 240), Image.LANCZOS)
    mini.save(OUT / "mini" / f"{f.stem}.webp", quality=80, method=6)
    print(f"{f.name}: {im.size} -> {big.size}, {(OUT / f'{f.stem}.webp').stat().st_size // 1024} KB")
