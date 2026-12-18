# QUIRK RUN: diseño aprobado

Fan game **no oficial** con personajes de Quirkies. Juego de laberinto original: nombre, laberinto, sonidos y comportamientos propios. El aviso «UNOFFICIAL FAN GAME» se ve siempre.

**Crédito:** «CODED BY DEGOS», discreto y con el mismo estilo en la máquina y en el ticket: letra pixel del juego, morado apagado (`#5a4a8a`), pequeño y en una esquina. En la portada va abajo a la derecha; jugando, arriba a la derecha bajo el récord (abajo están los objetos); en el ticket, abajo a la derecha.

## Reparto
- **Prota:** Quirkie #2757 (cabeza menta, halo, antenas con anillos azules, chaqueta azul marino, bufanda naranja).
- **Perseguidores:** los Bones 1/1. Ooze #286 (verde), Gum #1836 (rosa), Golden #1427 (amarillo) y Fire #364 (blanco con llamas).
- **Logo y título:** la calavera #1773 Bare Bones.

## Reglas
- Cada halo vale 10 puntos. El nivel se completa cuando no queda ninguno. No hay pasillos vacíos: 104 halos cubren todo el laberinto, también alrededor de la guarida y el túnel; solo la casilla de salida del prota está libre. El bonus sale al comer 35 y 70.
- **Latas Quirk Quencher:** hay 4, una en cada esquina, y valen 50. Asustan a los adultos durante 6 s: huyen del prota (en cada cruce toman el camino que más les aleja), tiemblan y parpadean azul↔blanco todo el susto (2,5 veces por segundo); los 2 últimos s parpadean azul↔su color, aviso de que vuelven. Con «reducir movimiento», azul fijo. El prota brilla con poder: halo dorado que late, contorno iluminado y chispas girando; el brillo se apaga en esos 2 últimos s. Cazarlos seguidos da 200, 400, 800 y 1600.
- **Bonus:** sale dos veces por nivel debajo de la guarida y dura 9 s. Por orden: donut 100, pizza 300, helado 500, sandía 700, OVNI 1000, bombilla 2000 y moneda Q 5000.
- Hay 3 vidas y una extra a los 10.000 puntos. El túnel lateral te saca por el otro lado.
- Cada nivel va más rápido y el susto dura menos.

## La guarida
- Los 4 bebés empiezan sentados y se levantan de uno en uno: nube mágica, se convierten en adultos y salen por la puerta.
- **Si cazas a uno:** estalla en huesos, vuelve a ser bebé, gatea de vuelta a la guarida al doble de velocidad, se queda 3 s mareado y se levanta otra vez.
- **Si te pillan:** te mareas, das una vuelta, caes y pierdes una vida. Los cuatro vuelven a la guarida como bebés.

## Personalidades
- **Golden:** te persigue directamente.
- **Gum:** te corta el paso apuntando hacia donde vas.
- **Fire:** si te ve en línea recta, embiste a toda velocidad.
- **Ooze:** es más lento y deja un rastro de baba que te frena.
- De vez en cuando cada uno va a su esquina a descansar.

## Pantalla y controles
- El juego va dentro de la pantalla vertical de una recreativa (`art-src/cabinet.webp`). El aspecto de tubo CRT lo pone el código: scanlines, viñeta, reflejo del cristal, esquinas redondeadas y el tubo que se enciende (una línea que se abre) y se apaga. Curvatura, brillo de fósforo y luz sobre el mueble: aún no.
- **Recreativa y zoom:** la página abre con la recreativa entera, la portada en su pantalla e INSERT COIN parpadeando. Al pulsar una tecla o tocar: moneda, la cámara vuela 1,1 s hasta que la pantalla llena la ventana, el tubo se enciende y READY. En el game over el tubo se apaga y la cámara vuelve a la recreativa con la pantalla apagada. Con «reducir movimiento» la cámara corta en vez de volar. En la portada solo inician partida las teclas de juego (letras, números, espacio, Enter, flechas) y el botón principal del ratón; con el dedo, al levantarlo, que es cuando el móvil deja sonar. Favicon: la calavera del logo con sus halos. Alrededor, la misma sala desenfocada, para que un móvil vertical no tenga franjas vacías.
- **Controles:** flechas o WASD. En el móvil, deslizar el dedo en cualquier parte de la página, sin levantarlo para encadenar giros. En el ordenador, arrastrar con el ratón hace lo mismo. P o Esc pausa (también al cambiar de pestaña); M o el altavoz de arriba a la derecha quita el sonido, y se recuerda.
- **Para que se juegue fluido:**
  - los giros se recuerdan hasta el siguiente hueco;
  - la marcha atrás es instantánea;
  - un giro hasta 0,25 casillas tarde también vale;
  - la lógica integra el tiempo real de cada fotograma;
  - se dibuja a la densidad real de la pantalla, con el laberinto pintado una sola vez.
- **Pantallas:** título, READY, juego, nivel completado y game over. El récord se guarda en localStorage.
- **Sonido (`audio.js`):** 8 bits originales, sintetizados con WebAudio, sin ficheros. Melodías compuestas para el juego: portada, arranque, laberinto, susto, nivel completado y game over. Efectos: moneda, halo (dos notas alternas), lata, cazar un Bone, bonus, vida extra, nube mágica, embestida de Fire, caída y los de la impresora. No suena nada hasta la primera tecla o toque.
- **Tamaños:** adultos de 52 px y bebés de 37 px. Todos deben verse del mismo tamaño: la media geométrica de altura y cabeza no se desvía más del 10 %, y ninguna de las dos más del 20-25 %.

## Ticket (fase 5)
- **Dónde:** impresora a la derecha de la recreativa; en el móvil, debajo de la pantalla.
- **Impresora:** LCD con letras menta (SCORE, TOTAL, PRINTING con barra, TEAR OFF) y botón rosa de recreativa.
- **Nombre:** nick con arroba, como en normiesbreakout. Se recuerda y se puede imprimir sin nombre.
- **Aspecto:** papel crema con bordes en zigzag, tinta azul marino y rosa, y dibujos en pixel art.
- **Contenido:** logo, nick, fecha, número de partida, puntuación, Bones atrapados con sus caras, objetos con sus iconos, estadísticas, total, código de barras y aviso de fan game.
- **Flujo:** sale a tirones con un «tic», lo arrancas y se abre en grande para guardarlo o compartirlo.
  - Tras el game over la impresora queda lista con el botón enfocado: Intro imprime e Intro lo arranca.
  - Sin nick, el primer toque lo pide y el segundo imprime como «anonymous». Un doble toque rápido no cuenta como segundo toque.
  - Mientras espera un ticket, una tecla suelta no empieza otra partida; tocar la pantalla de la recreativa sí.
  - La tarjeta (1080x1350) se guarda como imagen y, si el navegador lo permite, se comparte.
- Sin ranking online.

## Dónde vive
- La página es `habbo-room/quirk-run/` y se sirve en `/quirk-run/`.
- Las hojas de ChatGPT están en `scripts/quirk-run/art-src/`. `build-sprites.py` las recorta y las pixela a `habbo-room/quirk-run/assets/`.
- **Tests:**
  - con Node: `quirk-test.js` (movimiento), `bones-test.js` (Bones y guarida), `cans-test.js` (latas, bonus y niveles), `assets-test.js` (sprites y tamaños), `audio-test.js` (partituras y sonidos) y `ticket-test.js` (nick, tintas y desglose de puntos);
  - en Chromium, con `node server.js` en marcha: `quirk-e2e.js` (recreativa, juego y sonido) y `ticket-e2e.js` (impresora).

## Fases
1. Laberinto, prota y halos. **Hecha.**
2. Bones, guarida e igualar los tamaños. **Hecha.**
3. Lata, sustos y bonus. **Hecha.**
4. Recreativa, CRT, pantallas y sonido. **Hecha**, salvo curvatura, fósforo y luz sobre el mueble.
5. Impresora de tickets. **Hecha.**
