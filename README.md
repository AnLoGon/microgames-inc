# Microgames Inc. 0.5

Homenaje a **WarioWare: Do It Yourself** (Nintendo DS): un editor visual de microjuegos de 4 segundos, 8 segundos o infinitos, más una colección de ejemplos jugables. Todo funciona en el navegador, sin servidor y sin instalar nada.

La portada incluye el botón **🆕 Novedades**, con el registro de actualizaciones, mejoras y arreglos de cada versión.

El escenario interno es de **1280×720 píxeles** y se muestra siempre con proporción 16:9, sin deformar los sprites.

## Cómo ejecutarlo

Abre `index.html` con doble clic (funciona desde `file://`).
No hay backend, ni build, ni dependencias: HTML, CSS y JavaScript clásicos.

## Qué incluye

- **Editor visual sin código**
  - Escenario de 1280×720 con sprites pixel-art de 16×16 que se escalan al tamaño del objeto.
  - Objetos de entre **48×48 y 256×256 px**, ajustables con campos numéricos, presets o arrastrando el tirador azul de la esquina inferior derecha.
  - Objetos con **4 animaciones** por objeto. Cada animación tiene nombre (máximo **12 caracteres**), **4 celdas** editables y velocidad de **1 (más lenta) a 5 (más rápida)**, en un editor de píxeles con **zoom de 8 a 32 px por celda**, **cuadrícula opcional**, herramientas de **lápiz, goma, relleno, cuadrado y círculo por arrastre** (con opción de relleno), **selector de color**, deshacer/rehacer y una **rueda de color cuadrangular con selector HEX**. Cada color nuevo se guarda en una casilla libre y **no recolorea los píxeles ya dibujados**; solo se conserva la casilla **transparente** como atajo.
  - **Mis objetos**: guarda en el navegador los objetos que creas o personalizas, con sus 4 animaciones, para reutilizarlos en cualquier microjuego.
  - Al añadir un objeto puedes elegir un **sprite predefinido**, empezar con un **lienzo vacío** desde cero o usar uno de **Mis objetos**.
  - Etiquetas de objetos y zonas a alta resolución sobre el escenario, con nombres y medidas.
  - Colocación inicial en un punto fijo o aleatoria dentro de una zona definida por ti.
  - Zonas dibujables dentro o fuera del escenario.
  - **Editor de fondos** con 11 texturas predefinidas (liso, rejilla, puntos, damero, rayas, atardecer, estrellas, ladrillos, ondas, nubes y circuito), colores base/acento, paletas rápidas, **importación de imágenes JPG/PNG** desde el dispositivo y un **lienzo de dibujo píxel a píxel** con las mismas herramientas que el editor de píxeles (lápiz, borrador, relleno, cuadrado, círculo, cuentagotas, zoom, cuadrícula, deshacer/rehacer y rueda de color). Si la imagen no es 16:9 se estira para ocupar todo el escenario de 1280×720.
  - Reglas *sujeto → disparador → acciones*, con repetición opcional.
  - **Textos en el escenario**: hasta 30 textos fijos con contenido, fuente, tamaño, color y alineación. Se colocan con la herramienta **T Texto** o desde la pestaña **Juego**.
  - **Objetos invisibles**: dejan de dibujarse, no reciben toques ni se ven afectados por reglas de contacto, movimiento o animación, pero conservan su interruptor ON/OFF.
  - **Rejilla** visible sobre el escenario (casilla junto a Deshacer): al activarla, objetos y zonas se ajustan a la cuadrícula; al desactivarla se mueven libremente.
- **Disparadores**
  - Tocar (este objeto / cualquier punto del escenario).
  - Contacto (tocar objeto/zona, solaparse con objeto/zona).
  - Animación (una animación y celda concretas / fin de animación).
  - Tiempo (en un punto / durante un intervalo), con un mínimo de **0,1 segundos**.
  - Interruptor (un objeto se enciende, está encendido, se apaga o está apagado).
  - Victoria / derrota (ganar, después de ganar, antes de ganar, perder, después de perder, antes de perder).
  - **Varios activadores por regla** combinados con **Y** (se cumplen todos) u **O** (basta con uno), hasta 6 activadores extra.
- **Acciones**
  - Movimiento en línea recta (dirección fija o aleatoria, hacia un punto, desde otro sitio u objeto), con velocidad de **1 a 5**. La dirección aleatoria elige una de las **8 direcciones** de la cuadrícula.
  - Salto a punto/zona (cualquier punto o intentando no solaparse) o a un objeto.
  - Vagar (meneo, billar, volar, balón), detenerse, intercambiar posiciones, acercarse a un objeto y **voltear** (girar 90/180/270/360° o invertir horizontal/verticalmente, al momento o animado durante la duración indicada). Deambular y acercarse también usan velocidad de **1 a 5**. El balón conserva el impulso y la dirección del movimiento anterior y rebota hasta el borde superior de su zona.
  - Los contactos y rebotes con zonas usan solo los píxeles visibles: los huecos transparentes no chocan con los bordes.
  - Derrota, sonido, interruptor ON/OFF, cambiar a una animación y celda concretas o detener animación.
  - **Objeto invisible** (ocultar o volver a mostrar) y **Añadir texto** temporal con fuente, tamaño, color, alineación, posición y duración.
  - Efectos: destello, confeti, temblor y congelar. Congelar invierte los colores del fondo y los objetos, bloquea los toques, deja el reloj en marcha y, si sigue activo al agotarse el tiempo, hace que el microjuego termine en derrota.
  - **Orden visible y editable**: cada acción lleva un número y se puede arrastrar con el asa **⋮⋮** o mover con **▲ / ▼**.
- **Lógica por objeto**
  - La pestaña **Lógica** muestra solo las reglas del objeto seleccionado; al cambiar de objeto se mantiene la pestaña abierta.
  - Cada regla se puede **copiar** con **⧉** y **pegar** en otro objeto eligiendo el destino.
- **Objetivo de victoria**
  - Solo mediante **interruptores encendidos**: dentro de una condición todos los objetos deben estar ON (**Y**).
  - Hasta **5 condiciones alternativas**: se gana al cumplirse cualquiera de ellas (**O**).
  - Si no hay condiciones configuradas, se gana sobreviviendo hasta el final del tiempo.
- **Juego**
  - Ratón en ordenador y táctil en móvil/tablet.
  - El tiempo siempre llega a cero: ganar o perder es un estado, no un final anticipado.
  - Barra de tiempo, pausa, silencio, reintento y salida.
  - **Pista de entrada**: antes de empezar se muestra solo la pista del jugador, en blanco sobre negro y a tamaño grande, durante **1,5 segundos**, con un sonido característico y sin poder saltarla.
  - El campo de pista admite como máximo **20 caracteres, incluidos espacios**, con contador en el editor.
  - Resultado y regreso al editor tras una prueba.
- **Prueba desde el editor**
  - Selector de velocidad **0,5× / 1× / 2× / 3×** antes de probar; también se puede cambiar en vivo desde el panel de prueba.
  - Puedes mostrar u ocultar el panel con el estado **ON/OFF** de los interruptores de los objetos antes de probar.
  - Panel **Interruptores** con el estado ON/OFF de cada objeto, la marca **invisible** y el aviso de pausa.
  - La prueba no modifica el borrador.
- **Maratón**
  - Microjuegos consecutivos con **4 vidas**: cada derrota resta un corazón y al quedarse sin vidas termina la partida.
  - Los corazones se muestran en grande al ganar y al perder cada ronda.
  - Sin botones de siguiente/salir durante las rondas: tras una breve pausa se carga automáticamente el siguiente microjuego.
  - Cada 5 rondas el tiempo y la música se aceleran (hasta ×2.5).
  - Los microjuegos infinitos quedan fuera de la selección del maratón.
- **Contenido y datos**
  - 6 microjuegos de ejemplo: Ninja Escurridizo, Bomba o Plátano, Bombas Saltarinas, Lluvia de Estrellas, Cohete al Espacio y Fiesta Infinita.
  - Importar y exportar microjuegos como archivo `.json`.
  - 15 efectos de sonido 8-bit (incluido el de la pista de entrada) y 7 pistas chiptune seleccionables.
  - Guardado automático en `localStorage`, borrador de sesión y copias de los ejemplos.

## Novedades de 0.5

- **Giros animados en «Voltear»**: si indicas una duración mayor que **0 ms**, el objeto rota progresivamente durante ese tiempo en lugar de esperar y girar de golpe. Con **0 ms** el cambio sigue siendo inmediato. Los volteos horizontales y verticales se pliegan como una tarjeta.
- **Zonas con colisiones por píxeles**: los píxeles transparentes de los objetos ya no tocan, se solapan ni rebotan con los bordes de las zonas. Solo cuentan los píxeles visibles, también al deambular.
- **Fondos dibujados**: el editor de fondos estrena una pestaña **Dibujo** con el mismo lienzo y las mismas herramientas que el editor de píxeles: lápiz, borrador, relleno, cuadrado, círculo, cuentagotas, relleno de formas, zoom, cuadrícula, deshacer/rehacer, mover el dibujo y rueda de color con HEX.
- **El dibujo se guarda con el microjuego**: tiene prioridad sobre las texturas predefinidas y los píxeles transparentes muestran el color base del fondo. El lienzo es de **32×18** y se estira para ocupar todo el escenario 1280×720.
- **Deshacer y rehacer fiables** en el editor de píxeles y en el lienzo del fondo: al rehacer se recupera el último cambio realizado.
- **Versión visible actualizada**: el título, la marca y el pie muestran **0.5**.

## Novedades de 0.4.3

- **Balón con impulso**: si antes se ejecutó un movimiento en línea recta, el balón conserva su fuerza y dirección (horizontal, vertical o diagonal). La gravedad lo hace botar y cada rebote alcanza el borde superior de la zona de deambulación.
- **Píxeles sólidos**: los píxeles transparentes de los objetos ya no son pulsables ni cuentan en los contactos y solapamientos entre objetos. Solo los píxeles con color reciben toques y colisiones, incluso con objetos girados o invertidos.
- **Acción Voltear**: gira un objeto **90°, 180°, 270° o 360°**, o lo invierte horizontal o verticalmente. Puede ocurrir inmediatamente o después de un retardo en milisegundos.
- **Versión visible actualizada**: el título, la marca y el pie muestran **0.4.3**.

## Novedades de 0.4.2

- **Balón con rebote constante**: al deambular en modo **Balón**, el objeto bota siempre a la misma altura. Ya no pierde impulso en cada bote ni se detiene al cabo de unos segundos.
- **Dirección previa respetada**: si antes se ejecutó un «Movimiento · En línea recta», el balón conserva su dirección horizontal en lugar de elegir una nueva al azar.
- **Objetos visibles en las acciones**: en acciones como **Saltar a otro objeto**, el desplegable muestra el objeto elegido en vez de quedarse en «— Elige objeto —».
- **Confirmación al salir**: si cierras el editor con cambios sin guardar, se pide confirmación con las opciones **Seguir editando**, **Guardar y salir** y **Salir sin guardar**.
- **Versión visible actualizada**: el título, la marca y el pie muestran **0.4.2**.

## Novedades de 0.4.1

- **Los colores ya no recolorean todo el sprite**: cambiar el color activo o escribir un HEX solo afecta a los trazos nuevos. La sección «Colores del objeto» se reduce al color **transparente**, que sigue disponible como atajo para borrar.
- **Asignación automática de colores**: cada color elegido con la rueda o el HEX se guarda en una casilla libre de la paleta del objeto. Si el objeto ya usa las 15 casillas, se avisa para que liberes alguna borrando píxeles, en lugar de recolorear los existentes.
- **«Ver interruptores» visible**: el texto aparece con un estilo destacado junto a su casilla, a la derecha del botón **Guardar** en la barra superior del editor.
- **Versión visible actualizada**: el título, la marca y el pie muestran **0.4.1**.

## Novedades de 0.4

- **Formas en el editor de píxeles**: herramientas de **cuadrado** y **círculo** por arrastre (ratón o dedo), con el color de trazo activo y una casilla para elegir **relleno sí/no**.
- **Colores a medida**: el editor incorpora una **rueda de color cuadrangular**, un deslizador de tono y un **campo HEX editable** para fijar el color exacto de cada trazo.
- **Paleta por objeto**: cada objeto guarda sus 15 colores, de modo que personalizarlos no cambia el aspecto de los demás objetos ni de los ejemplos.
- **Fondos con imagen**: el editor de fondos permite **importar JPG o PNG** desde el dispositivo. La imagen se adapta al escenario **1280×720** estirándola si no tiene proporción 16:9.
- **Congelar con derrota automática**: si el efecto Congelar sigue activo cuando llega a cero el tiempo, el microjuego termina en derrota.
- **Texto «Ver interruptores»** visible junto a su casilla en la barra del editor.
- **Versión visible actualizada**: el título, la marca y el pie muestran **0.4**.

## Novedades de 0.3.2

- **Velocidades de movimiento mejoradas**: 60/120/240/480/720 px/s en los niveles 1 a 5.
- **Congelar permanente**: El efecto se mantiene hasta que termina el tiempo del microjuego, bloquea los toques y mantiene el reloj en marcha.
- **Sonido de derrota automático**: Al activar el efecto Congelar se reproduce automáticamente el sonido "Derrota".
- **Interfaz mejorada**: Texto "Ver interruptores" al lado del checkbox para localizarlo fácilmente.
- **Version visible actualizada**: El título y versión visible del producto ahora muestra 0.3.2.

## Controles

| Acción | Ratón / táctil |
| --- | --- |
| Jugar / pulsar botones | Clic o toque |
| Interactuar con el microjuego | Clic o toque sobre el escenario |
| Pausa | Botón ⏸ o `Esc` |
| Salir | Botón ✕ |

## Estructura

```
index.html        Estructura de pantallas, modales y carga de scripts
css/styles.css    Diseño retro responsive
js/core.js        Esquema, normalización, almacenamiento, import/export, modales
js/sprites.js     Paletas por objeto, sprites 16×16, texturas e imágenes de fondo, miniaturas 16:9
js/audio.js       Efectos de sonido y música chiptune con tempo variable
js/engine.js      Motor de simulación (triggers, acciones, tiempo, dibujo)
js/examples.js    Microjuegos de ejemplo
js/editor.js      Editor visual, reglas, objetos, zonas, fondos y línea de tiempo
js/pixel.js       Editor de píxeles 16×16 y editor del fondo dibujado 32×18 con las mismas herramientas
js/player.js      Reproductor, pista de entrada, resultados, pausa y maratón
js/app.js         Navegación, galería, borradores, ayuda y ajustes
```

## Notas

- Los microjuegos se guardan en el navegador (`localStorage`), no en la nube. Exporta un `.json` si quieres conservarlos o compartirlos.
- «Mis objetos» también se guarda en `localStorage`; si borras los datos del navegador se pierden esos objetos guardados (los ya colocados en un microjuego se conservan con él).
- Cada objeto tiene su propia paleta de 15 colores. El color activo de la rueda/HEX se asigna a una casilla libre al dibujar, así que los píxeles ya pintados conservan su color. Si el objeto ya usa las 15 casillas, borra píxeles de algún color para liberar una.
- Las imágenes de fondo se guardan dentro del microjuego como datos incrustados. Usa imágenes no demasiado grandes para que quepan en el espacio de `localStorage`; si necesitas conservar muchos fondos, exporta el microjuego a `.json`.
- El fondo dibujado se guarda con el microjuego como una rejilla de 32×18. Tiene prioridad sobre las texturas; usa «Borrar todo» en la pestaña Dibujo para volver a la textura. Los píxeles transparentes muestran el color base.
- Los textos fijos del escenario se dibujan por debajo de los objetos; los textos de la acción «Añadir texto» aparecen por encima y pueden tener duración o quedarse hasta el final.
- Un objeto invisible conserva su interruptor ON/OFF y puede volver a mostrarse con la misma acción «Objeto invisible».
- Los ejemplos siempre están disponibles; al editarlos se abre una copia sin guardar.
- Los microjuegos antiguos creados en 320×240 se adaptan automáticamente a 1280×720 al cargarlos. Los creados con la versión 0.2 convierten sus 4 celdas y su velocidad en fps a la primera de las 4 animaciones nuevas.
- Los objetivos antiguos de tocar o alcanzar siguen siendo jugables; al editar una copia, el editor los convierte al sistema de interruptores cuando puede deducir la condición.
