# Mejoras tras la prueba con usuario intermedio

## Qué cambia

1. **Jugada consultada y tablero (P1).** Una referencia explícita del texto tiene
   prioridad sobre el contexto anterior. La interfaz mantiene por separado la
   jugada consultada y la posición: para explicar `5. Ag5` muestra la posición
   después de la cuarta jugada negra, el chip `5. Ag5` y el resaltado de Ag5.
   Los hilos y títulos de sección vuelven a esa posición. Las flechas comparan
   jugada real (naranja continua) y candidata (verde discontinua). Si coinciden,
   se muestra una sola flecha. Las variantes comienzan antes del primer movimiento;
   `‹`/`›` aplican o deshacen una media jugada y Esc restaura el contexto anterior.

2. **Explicación antes que cifras (P2).** Se presentan cambio conceptual,
   alternativa y motivo, evaluación secundaria y líneas reproducibles. Una
   imprecisión no se describe como error grave porque lo sugiera la pregunta.
   Los límites y la fuente están en «Sobre esta explicación».
   El recorrido de estas partidas usa plantillas, no un LLM en vivo: se añadió
   `review_teaching.py` para obtener hechos legales de piezas, casillas, capturas
   y respuestas de las variantes guardadas. No se atribuye al usuario una intención
   ni se deduce una causa táctica única únicamente a partir de centipeones.

3. **Profundización sin repetir (P3).** El cliente envía los párrafos ya mostrados
   del padre y las ampliaciones anteriores. `/api/review/followup` añade un hecho
   distinto respaldado: siguiente paso del plan, seguridad de la pieza, capturas
   legales disponibles al rival o diferencia de iniciativa. Comprueba repeticiones
   y, al agotar detalles, ofrece repreguntas sin volver a publicar el mismo texto.
   No se instala ni exige un modelo nuevo. La ruta opcional de Ollama `/api/chat`
   también admite ancestros y pide explícitamente no repetirlos; esa integración
   no sustituye las plantillas del recorrido ni garantiza por sí sola deduplicación
   semántica de cualquier respuesta libre de un modelo.

4. **Revisados explícitos (P4).** El renderizado y la navegación ya no marcan
   jugadas. Se marca la jugada explicada al enviar una consulta pertinente o abrir
   su explicación; un resumen no marca automáticamente todas las jugadas citadas.
   El tooltip del contador explica la regla. La persistencia nueva está versionada
   por huella del PGN. Las claves antiguas `iajedrez:reviewed:<partida>` no se borran;
   cuando no existe progreso nuevo, se reconstruyen únicamente consultas guardadas
   con explicación identificable, no las marcas antiguas causadas por navegación.

5. **Bando y perspectiva (P5).** Abre «¿Blancas o negras? · Elegir bando y
   contadores», encima de los contadores. Confirma el bando; se conserva por partida
   y aparece «Tú» junto al nombre. `?jugador=blancas` o `?jugador=negras` permite
   preseleccionarlo explícitamente. Sin confirmación se indica que blancas es una
   elección provisional, no una identidad detectada. El selector de contadores
   cambia entre tus jugadas y las del rival. Las cifras de posición conservan la
   perspectiva blanca, pero añaden «ventaja de blancas/negras» o «posición equilibrada»;
   la pérdida estimada se etiqueta aparte y no se confunde con evaluación absoluta.

   Los informes históricos contienen principalmente jugadas blancas. Se informa
   la cobertura parcial/ausente, sin interpretar datos faltantes como cero errores.
   «Completar análisis de este bando» calcula las decisiones pendientes con Stockfish,
   bajo el mismo bloqueo y parámetros del motor. Los resultados complementarios se
   reutilizan en memoria por partida/huella sin sobrescribir el informe histórico.
   Esta operación puede tardar minutos y requiere Stockfish instalado; al reiniciar
   el servidor puede ser necesario repetir el complemento. La selección del bando
   y las conversaciones sí persisten en el navegador.

6. **Inicio útil (P6).** Antes de consultar se muestran resultado, bando de referencia,
   errores graves conocidos y hasta tres preguntas basadas en ellos. Si no hay
   análisis, se informa; no se inventa un resumen del rival. Consultas y revisados
   siguen en cero hasta que el usuario actúa. `suggestions=0` conserva el resumen
   pero oculta las preguntas sugeridas, respetando esa configuración existente.

## Archivos y comprobación

La coordinación permanece en `static/review.js`; los contadores, en
`static/ihc-ui.js`. `static/player-context.js` maneja selección/cobertura y
`static/review-teaching.js` presenta la explicación estructurada. Los endpoints
se integran en `app.py`, con generación fundamentada en `review_teaching.py`.
Se conservan los hilos y sus IDs, «Usar sugerencia», Tab, `/`, la calibración,
el mapa ocular y la grabación. Los ajustes de bando se despliegan sin ocupar el
espacio permanente del tablero; se comprobó el layout de escritorio y móvil.

Después de actualizar, **reinicia el servidor y recarga con Ctrl+Shift+R**: se
añadieron rutas backend, no solo archivos estáticos. No borres los datos del sitio
si quieres conservar las conversaciones y sesiones anteriores.

```bash
node --test tests/test_*.js
venv/bin/python -m pytest -q
venv/bin/python tests/ui_ux_review.py
venv/bin/python tests/ui_timeline.py
venv/bin/python tests/ui_usability.py
venv/bin/python tests/ui_gaze_heatmap.py
venv/bin/python tests/ui_session_replay.py
```

`tests/ui_ux_review.py` comprueba la referencia explícita a Ag5 desde otro contexto,
posición previa, flechas, apertura de hilo/sección, variantes, ampliación a Dd2,
ausencia de marcas al navegar, progreso, persistencia, selección de negras y resumen
inicial clicable. Las pruebas de generación y complemento del rival usan evidencia
guardada y un motor simulado para comprobar cobertura/caché. Sin Stockfish real se
omiten las pruebas que requieren ejecutarlo; no se afirma haber validado una nueva
búsqueda real del rival ni una sesión con Ollama.
