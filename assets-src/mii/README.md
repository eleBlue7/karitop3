# Mii de Jaz

`original/miijaz.jpeg` es el Mii original de Jaz (captura de Tomodachi Life, con ropa y la manzana).
Mii Studio de Nintendo no puede dibujar la ropa ni la manzana, así que se usa la foto, cortada en partes.

`rig.py` borra el fondo menta, separa la foto en capas del mismo tamaño y les borra los rasgos a la cara
(ojos, cejas y boca se dibujan en vectores en `src/components/mii/MiiFace.jsx`, así cambia de expresión):

    python rig.py original/miijaz.jpeg ../../public/assets/mii

Necesita Pillow, numpy y opencv-python-headless. Capas: pierna-i, pierna-d, torso, brazo-i, brazo-d,
cabeza, flequillo y manzana.

Si cambias la foto, revisa en `src/components/mii/rig.js` los puntos de giro (caderas, hombros, cuello)
y en `MiiFace.jsx` la posición de ojos, cejas y boca: todo está en píxeles de la foto original.
El suelo por donde camina en cada fondo está en `src/lib/wallpapers.js` (`ground`).
