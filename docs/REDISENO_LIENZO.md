# Rediseño: lienzo de análisis (`/lienzo`)

El inicio (`/`) es el historial de partidas: la de Timmy-t abre este lienzo (`/lienzo`, también `/?game=entrevista`) y las de Mauricio y Gemini, el análisis de tres columnas (`/?game=…` o `/anterior?game=…`). El análisis anterior de Timmy-t sigue en `/anterior?game=entrevista`.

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

## Distribución

- **Índice lateral**: grupo «Perdió ♘» con Desenlace, Antes (el error), Resumen, Alternativa 1, Alternativa 2 y Comparar
  alternativas. Lo pendiente aparece atenuado con la consulta que lo genera. «Perdió ♕» es un ejemplo de cómo se agruparía otra
  pieza. Abajo, **Lista de jugadas** (L) abre la lista completa con un tablero para explorar libremente.
- **Lienzo** (centro): vacío al inicio; se arrastra para moverse, rueda para acercar, «Ver todo» (F).
- **Vista general** (abajo a la derecha): minimapa con el rectángulo de la vista; se puede pulsar o arrastrar.
- **Consulta** (abajo): cuadro de texto y recuadro de consultas sugeridas numeradas (la siguiente resaltada).

## Ideas adaptadas de DesignTrace (CHI '26)

| DesignTrace | En IAjedrez |
|---|---|
| Nodos como unidades interactivas con historia local (← →) | Tableros de Desenlace y Alternativas con su propia navegación y atajos. |
| Rastro de exploración en el lienzo (escala macro) | Nodos enlazados como lista/línea de tiempo y ramas «alternativa 1/2». |
| Mostrar cómo el prompt da forma al resultado (D2) | Cada nodo indica «↳ Consulta N: «…»» que lo generó. |
| Atributos semánticos (Palette) | Etiquetas en los nodos: pieza, jugada y motivo (p. ej. «Casilla controlada»). |
| Template con huecos variables | Consulta 1 con el hueco de la pieza sugerido por la IA. |
| Trazabilidad a varias escalas (D3) | Índice (cronológico), vista general (espacial) y nodos contraíbles (–). |
| Historias no lineales reutilizables (D4) | El lienzo se conserva en `localStorage` (`iajedrez:lienzo:v1`); «Reiniciar lienzo» lo borra. |

## Atajos

← → Inicio Fin (tablero seleccionado o lista de jugadas) · Tab (pasar entre nodos) · / (escribir) · L (lista) · F (ver todo) ·
+ − (zoom) · ? (ayuda) · Esc (cerrar).
