# Dibuja los cursores estilo Windows XP como pixel art (public/cursors/).
# B = negro, W = blanco, espacio = transparente. Uso: python cursores.py
from PIL import Image, ImageFilter
import os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "public/cursors"

ARROW = """
B
BB
BWB
BWWB
BWWWB
BWWWWB
BWWWWWB
BWWWWWWB
BWWWWWWWB
BWWWWWWWWB
BWWWWWWWWWB
BWWWWWWBBBBB
BWWWBWWB
BWWBBWWB
BWB  BWWB
BB   BWWB
B     BWWB
      BWWB
       BB
"""

HAND = """
     BB
    BWWB
    BWWB
    BWWB
    BWWB
    BWWBBB
    BWWBWWBBB
    BWWBWWBWWBB
 BB BWWBWWBWWBWB
BWWBBWWWWWWWWBWWB
BWWWBWWWWWWWWWWWB
 BWWBWWWWWWWWWWWB
  BWBWWWWWWWWWWWB
  BWWWWWWWWWWWWWB
   BWWWWWWWWWWWB
   BWWWWWWWWWWWB
    BWWWWWWWWWB
    BWWWWWWWWWB
    BBBBBBBBBBB
"""

# Barra de texto negra con borde blanco (se ve en fondos claros y oscuros).
IBEAM = """
WWWW WWWW
WBBBWBBBW
 WWWBWWW
    BW
   WBW
   WBW
   WBW
   WBW
   WBW
   WBW
   WBW
   WBW
   WBW
   WBW
 WWWBWWW
WBBBWBBBW
WWWW WWWW
"""

MOVE = """
         B
        BWB
       BWWWB
      BWWWWWB
     BBBBWBBBB
    BB   BWB   BB
   BWB   BWB   BWB
  BWWBBBBBWBBBBBWWB
 BWWWWWWWWWWWWWWWWWB
  BWWBBBBBWBBBBBWWB
   BWB   BWB   BWB
    BB   BWB   BB
     BBBBWBBBB
      BWWWWWB
       BWWWB
        BWB
         B
"""

# Flecha con relojito de arena: "trabajando en segundo plano".
HOURGLASS = """
BBBBBBBBB
BWWWWWWWB
 BWWWWWB
 BWBBBWB
  BWBWB
   BWB
  BWWWB
 BWWBWWB
 BWBBBWB
BWBBBBBWB
BBBBBBBBB
"""

NO = """
     BBBBBBB
   BBWWWWWWWBB
  BWWBBBBBBBWWB
 BWWBB     BWWWB
 BWB      BWWWB B
BWB      BWWWB BWB
BWB     BWWWB  BWB
BWB    BWWWB   BWB
BWB   BWWWB    BWB
BWB  BWWWB     BWB
BWB BWWWB      BWB
 B BWWWB      BWB
 BWWWB      BBWWB
  BWWBBBBBBBBWWB
   BBWWWWWWWBB
     BBBBBBB
"""

COLORS = {"B": (0, 0, 0, 255), "W": (255, 255, 255, 255), "R": (200, 30, 30, 255)}


def draw(art, size=32, offset=(0, 0), img=None, recolor=None):
    img = img or Image.new("RGBA", (size, size), (0, 0, 0, 0))
    for y, row in enumerate(art.strip("\n").split("\n")):
        for x, ch in enumerate(row):
            if ch in COLORS:
                c = COLORS[ch]
                if recolor and ch in recolor:
                    c = recolor[ch]
                img.putpixel((x + offset[0], y + offset[1]), c)
    return img


def with_shadow(img):
    # Sombra suave abajo a la derecha, como los cursores de XP.
    alpha = img.getchannel("A")
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sh = Image.new("RGBA", img.size, (0, 0, 0, 90))
    shadow.paste(sh, (2, 2), alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(0.8))
    shadow.alpha_composite(img)
    return shadow


def save(name, img):
    img = with_shadow(img)
    img.save(os.path.join(OUT, f"{name}.png"))
    img.resize((img.width * 2, img.height * 2), Image.NEAREST).save(os.path.join(OUT, f"{name}@2x.png"))


os.makedirs(OUT, exist_ok=True)
save("arrow", draw(ARROW))
save("hand", draw(HAND))
save("text", draw(IBEAM))
save("move", draw(MOVE))
busy = draw(ARROW)
draw(HOURGLASS, img=busy, offset=(12, 13))
save("busy", busy)
# Espejado: la barra va de arriba-izquierda a abajo-derecha, como en XP.
no = draw(NO, recolor={"W": (230, 40, 40, 255)}).crop((0, 0, 18, 32)).transpose(Image.FLIP_LEFT_RIGHT)
no_full = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
no_full.paste(no, (0, 0))
save("no", no_full)
print("ok")
