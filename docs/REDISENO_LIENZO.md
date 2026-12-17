# Rediseño: lienzo de análisis (`/lienzo`)

El inicio (`/`) es el historial de partidas: la de Timmy-t abre este lienzo (`/lienzo`, también `/?game=entrevista`) y las de Mauricio y Gemini, el análisis de tres columnas (`/?game=…` o `/anterior?game=…`). El lienzo ya no enlaza al análisis anterior.

Implementa el bosquejo de `Rediseño.pdf` sobre la partida Timmy-t – Kuanynsh (el usuario juega con blancas).
Es solo interfaz: las respuestas de la IA se simulan con el informe real de Stockfish ya guardado
(`data/history/entrevista.json`); no se llama al motor ni a ningún modelo.

Archivos: `static/lienzo.html`, `static/lienzo.css`, `static/lienzo.js` y `static/lienzo-data.js`
(este último lo genera `scripts/generar_lienzo_datos.py` con python-chess; no editarlo a mano).

## Tareas del usuario y consultas

| Tarea | Consulta sugerida | Qué aparece en el lienzo |
|---|---|---|
| 0 · Analizar una partida sin motor | (objetivo: suma de las tres) | — |
| 1 · Ubicar el desenlace y retroceder | «Hola IAjedrez… perdí mi **caballo**, ¿me ayudas?» | Línea de tiempo: nodo *Inicio* ··· nodo *Desenlace* (45…Cxc7). El desenlace tiene historia local: ← retrocede hasta 41…f4. |
| 2 · Revisar los daños de la jugada sospechosa | «No recuerdo muy bien qué jugué, ¿puedes explicarme en qué me equivoqué?» | Hijos enlazados: 42.Cd7 → 43.Cc5 → 44.Cxe6 → 45.Cc7?? con tablero y explicación breve, y una tabla *Resumen*. |
| 3 · Buscar jugadas candidatas alternativas | «¿Qué pude haber hecho? Dame 2 jugadas alternativas.» | Ramas desde 45.Cc7??: *Alternativa 1* (45.Cg7+, +3,43) y *Alternativa 2* (45.Cc5, +0,96) con |◀ ◀ ▶ ▶|, flechas (azul: jugada mostrada; naranja discontinua: jugada esperada; roja: amenaza) y texto que se actualiza; nodo *Comparar alternativas* con los criterios material, rey y amenazas. |

La pieza de la consulta 1 es un hueco editable: IAjedrez sugiere las piezas según la partida (al escribir «perdí mi …» aparece
el autocompletado; Tab lo acepta). Si se elige otra pieza, la IA explica que se cambió y ofrece analizar el caballo.
Las consultas se pueden pulsar (ejecutar), copiar o pegar en el cuadro para editarlas. Las fuera de orden piden la anterior.

## Segundo recorrido: otros errores (consultas 4–6)

Repite las tareas 1–3 con los demás errores de la partida. Usa el mismo informe de Stockfish; la segunda alternativa
de cada posición se calculó una vez con MultiPV 2 (`scripts/calcular_segundas_alternativas.py` →
`data/history/entrevista_multipv.json`) y la interfaz no necesita el motor.

| Consulta | Qué aparece |
|---|---|
| 4 · «¿Qué otros errores cometí?» | Línea de tiempo 16.e4?? → 26.De3? → 33.Dd3?? → 45.Cc7?? (enlaza al análisis del caballo) y un nodo de errores menores (apertura, 25.g3, 29.Rf1, 35.Dd3 y el final ya perdido). |
| 5 · «Explícame mi error aquí 📍» | Tablero navegable con lo que permitía la jugada (o lo que dejó pasar) y un resumen con la señal de riesgo. |
| 6 · «Dame dos alternativas 📍» | Dos alternativas navegables y un nodo de comparación. |

«Aquí» es un hueco: toma el error seleccionado en el lienzo (o el botón «📍 Elegir aquí» de cada error) y se puede
cambiar desde el menú del hueco. También se reconoce escrito: «explícame mi error en la jugada 26». Si «aquí» es
45.Cc7, se usan las consultas 2 y 3 del caballo. Cada error aparece en el índice con Explicación, Resumen,
Alternativa 1, Alternativa 2 y Comparar alternativas.

| Error | Qué explica | Alternativas (Stockfish) |
|---|---|---|
| 16.e4?? (−4,68) | 16…Txc3! 17.Dxc3 dxe4, horquilla sobre d3 y f3 (las negras no la vieron) | 16.Te2 (+0,13), 16.Dd1 (+0,07) |
| 26.De3? (−2,21) | El peón de a6 estaba sin defensa: oportunidad perdida | 26.Txa6 (+2,35), 26.Tc7 (+1,40) |
| 33.Dd3?? (−3,29) | 33…Dxb2: el peón de b2 quedaba sin defensa | 33.Df3 (0,00, defensa indirecta por Dxf7+), 33.De2 (0,00) |

## Distribución

- **Barra superior**: «← Historial» a la izquierda (volver), y a la derecha solo las herramientas del lienzo. El logo también lleva al historial.
- **Índice lateral**: grupo «Perdiste el caballo ♘» con Desenlace, En qué te equivocaste, Resumen, Alternativa 1, Alternativa 2 y Comparar
  alternativas. Cada parte aparece cuando su consulta la genera; lo que falta no se anuncia. Abajo, **Lista de jugadas** (L) abre la lista completa con un tablero para explorar libremente.
- **Lienzo** (centro): vacío al inicio; se arrastra para moverse, «Ver todo» (F). Con panel táctil, deslizar dos dedos mueve, separarlos acerca y juntarlos aleja; con ratón, la rueda mueve y Ctrl+rueda acerca; con teclado, W A S D.
- **Vista general** (abajo a la derecha): minimapa con el rectángulo de la vista; se puede pulsar o arrastrar.
- **Consulta** (abajo): cuadro de texto y recuadro de consultas sugeridas numeradas (la siguiente resaltada).

## Ideas adaptadas de DesignTrace (CHI '26)

| DesignTrace | En IAjedrez |
|---|---|
| Nodos como unidades interactivas con historia local (← →) | Tableros de Desenlace y Alternativas con su propia navegación y atajos. |
| Rastro de exploración en el lienzo (escala macro) | Nodos enlazados como lista/línea de tiempo y ramas «alternativa 1/2». |
| Mostrar cómo el prompt da forma al resultado (D2) | El título de cada marco muestra «Consulta N» y el texto que lo generó (una vez por marco, no en cada nodo). |
| Atributos semánticos (Palette) | Etiquetas en los nodos: pieza, jugada y motivo (p. ej. «Casilla controlada»). |
| Template con huecos variables | Consulta 1 con el hueco de la pieza sugerido por la IA. |
| Trazabilidad a varias escalas (D3) | Índice (cronológico), vista general (espacial) y nodos contraíbles (–). |
| Historias no lineales reutilizables (D4) | El lienzo se conserva en `localStorage` (`iajedrez:lienzo:v1`); el atajo Mayús+Supr lo borra (pide confirmación y se puede deshacer). |

## Reglas de diseño aplicadas

Basadas en los resúmenes de `docs/sumup`. `tests/test_lienzo_design.js` protege las medibles.

| Cap. | Regla | En el lienzo |
|---|---|---|
| 1 | Consistencia, sin ambigüedad | Todos los tableros indican «Antes» o la jugada; «Ventaja» sustituye a «Eval.» y «Stockfish +1,74», con su explicación al pasar el ratón. |
| 2 | Similitud y proximidad | Etiqueta = dato (gris, plana); botón = acción (azul, con borde). Consultas alineadas en columnas, sin caja alrededor. |
| 3 | Jerarquía | Marcos y nodos usan encabezados reales (`h2`, `h3`). |
| 4 | Color redundante y contraste | Rojo solo para errores y amenazas. Flechas con trazo distinto (continuo, rayas, puntos), «!» y «✓» en la vista general. Contraste mínimo 4,5:1 en todos los modos. En las comparaciones se resalta la columna recomendada, no la fila del veredicto. |
| 5 | Avisos donde se mira | Avisos junto a la consulta, con icono cuando falta un paso; no los tapa la lista de jugadas. |
| 6 | Leer poco y bien | Texto de 12 px o más, sin mayúsculas sostenidas, textos iniciales recortados. |
| 7 | Una acción dominante | El botón de enviar solo se destaca cuando hay texto; si no, destaca la consulta siguiente. |
| 8 | Hecho, pendiente y progreso | ✓ en lo hecho, borde discontinuo en lo bloqueado (al pulsarlo explica qué falta) y «1 de 3» mientras responde. |
| 9 | Reconocer, no recordar | Leyenda de flechas en cada tablero de análisis, solo con lo que aparece en él. |

### Ordenar

El botón **▦ Ordenar** (o la tecla O) devuelve a su sitio los nodos movidos a mano y muestra todo el lienzo. Conserva
la jugada de cada tablero, la selección y los nodos contraídos, y ofrece «Deshacer».

### Modos de visualización

Botón **◐ Visualización** (`static/lienzo-display.js`); se combinan entre sí y se recuerdan en el navegador.

| Modo | Para | Qué hace |
|---|---|---|
| Tema: como el sistema, claro, oscuro | Poca luz, preferencia | En oscuro los colores con significado se aclaran: nada de rojo, azul o violeta oscuros sobre fondo oscuro. |
| Colores para daltonismo | Deuteranopía, protanopía | Azul = bien, naranja = error; nunca rojo contra verde. |
| Contraste alto | Baja visión, reflejos, proyector | Texto principal 7:1 o más y bordes marcados. Se activa solo si el sistema lo pide. |
| Texto grande | Baja visión | Textos un 20 % mayores en la interfaz y un 25 % en el lienzo; las tarjetas se ensanchan para que quepan. |

Sin activar nada, ningún dato depende solo del color: los errores llevan «!», las imprecisiones ▲ y lo correcto ✓;
la amenaza es una flecha más gruesa, la siguiente jugada va a rayas y la oportunidad a puntos. También se respeta el
contraste forzado de Windows.

## Inicio (`/`)

El historial de partidas comparte la interfaz del lienzo: `static/home.html` carga `lienzo.css` y `lienzo-display.js`, y
`static/home.css` añade solo lo propio. El modo elegido en **◐ Visualización** vale para las dos pantallas.

| Cap. | En el inicio |
|---|---|
| 1, 9 | Misma barra, panel lateral, tablero, etiquetas y notación (45.Cc7) que en el lienzo. |
| 4 | «!» en el error principal; borde discontinuo en lo pendiente y ✓ en lo completo. |
| 5 | Los avisos salen encima de la ficha, con icono si algo falló; el de importación, antes del campo PGN. |
| 6 | Sin párrafo de bienvenida. La consulta se lee aparte y el PGN queda plegado. |
| 7 | Una sola acción destacada por pantalla: elegir una partida y, después, abrir su análisis. |
| 8 | Progreso en cada partida: errores revisados o, en la de Timmy-t, consultas hechas en el lienzo. |

## Atajos

← → Inicio Fin (tablero seleccionado o lista de jugadas) · W A S D o Mayús+flechas (moverse por el lienzo) · Tab (pasar entre nodos) · / (escribir) · L (lista) · F (ver todo) ·
+ − (zoom) · Mayús+? (ayuda) · O (ordenar) · Esc (cerrar) · Mayús+Supr (reiniciar el lienzo).

El navegador no distingue deslizar dos dedos de girar la rueda, así que ambos desplazan; el pellizco llega como Ctrl+rueda.
Pellizcar fuera del lienzo no amplía la página (obligaría a recalibrar la mirada); Ctrl+rueda y Ctrl++ sí lo hacen.
