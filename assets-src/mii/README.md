# Mii de Jaz

Recreado a partir de la foto `src/assets/mii.jpeg` (Mii de Switch, que no exporta QR).

- Renders de cuerpo completo del servicio de Mii Studio de Nintendo, con fondo transparente.
- `front.png` de frente, `right.png` girado 35° (mira a la derecha), `left.png` girado 325°.
- `studio-data.txt`: los datos del Mii en formato Mii Studio (hex). Con ellos se puede volver a renderizar:
  `https://studio.mii.nintendo.com/miis/image.png?type=all_body&width=512&bgColor=FFFFFF00&characterYRotate=0&data=<hex>`

Rasgos usados (librería @pretendonetwork/mii-js):
mujer, color favorito rosado (7), cara 7, rubor 2, pelo 8 color 3, ojos 29 color gris (1) tamaño 5,
cejas 9 color 1, nariz 1 (tamaño 5, altura 7), boca 28, lunar (tamaño 3, x 3, y 17), altura 35, contextura 35.

Las versiones de la página (public/assets/mii/*.webp) son estas imágenes recortadas a 180 px de alto.
