# IAjedrez

**Rediseño en lienzo (17 dic. 2026):** `/lienzo` implementa `Rediseño.pdf` con la partida de Timmy-t: consultas sugeridas abajo, lienzo de nodos enlazados (desenlace, errores, resumen, alternativas y comparación), índice lateral, vista general y lista de jugadas. Respuestas simuladas con el informe guardado de Stockfish. Ver [diseño y adaptación de DesignTrace](docs/REDISENO_LIENZO.md). El inicio (`/`) sigue siendo el historial: la partida de Timmy-t abre el lienzo y las de Mauricio y Gemini el análisis de tres columnas. El análisis anterior de cualquier partida sigue en `/anterior?game=entrevista|mauricio|gemini`.

**Evaluación oculta del lienzo:** `/lienzo?evaluation=1`, panel del moderador con **Ctrl+Alt+U**; tareas manuales, participantes, mapa de calor y recorrido de mirada sin controles visibles durante la prueba. Grabación opcional de la pestaña con consentimiento y reproducción original, con mirada, con calor o combinada. Guardado local, descarga de vídeo y exportación JSON por separado. Ver [preparación y atajos](docs/EVALUACION_LIENZO.md).

**Panel de explicaciones actualizado:** respuestas en una línea temporal semántica,
sin tarjetas por frase ni «Paso N». **Profundizar** abre una consulta contextual
bajo demanda; las ramas se pueden contraer y se restauran junto con los borradores
y conversaciones por estudio/PGN. Se conservan tablero, relaciones con jugadas y
evaluación IHC. Consulta [diseño, arquitectura y principios de PromptChainer](docs/REDISENO_EXPLICACIONES.md).

**Historial precargado:** las tres partidas incluyen informes reales de Stockfish guardados en `data/history/`. Al abrirlas, la tabla se carga directamente sin recalcular la partida, incluso después de reiniciar el servidor. Cada informe conserva su fecha, motor y parámetros. Los cambios de PGN o parámetros invalidan el informe correspondiente; probar candidatas nuevas sigue requiriendo el motor.

**Tercer caso disponible (7 nov. 2026):** el historial del inicio incluye j017371–zhorzho11 y su conversación con Gemini. El estudio `/?game=gemini` verifica 34 decisiones blancas y dos decisiones negras con Stockfish, responde a las consultas sobre nivel, recomendaciones y notación, y ofrece práctica con recursos vinculados. Ver [síntesis y correcciones](static/conversacion-gemini.md). No requiere Ollama.

**Actualización vigente — Timmy-t–Kuanynsh (6 nov. 2026):** la página principal carga la partida y conversación aportadas (Lichess, 54 jugadas, 3+0). Contrasta las 54 decisiones blancas con Stockfish real y permite consultar 16.e4, 21.Te2, 29.Rf1 y 45.Cc7, reproducir variantes y practicar alternativas. Conserva el diseño aprobado. Ver [recorrido y resultados verificados](GUION_ENTREVISTA_STOCKFISH.md).

Stockfish 19 funciona en este equipo Windows desde `engines/stockfish/stockfish-windows-x86-64-universal.exe`, excluido de Git y detectado automáticamente. En otros equipos configura `STOCKFISH_PATH` o instala el motor en PATH. No es necesario Ollama. El estudio anterior descrito debajo permanece disponible en `/?game=mauricio`; `/demo` conserva la demostración preparada sin motor.

**Para retomar el trabajo con otro agente:** leer primero [Continuidad para agentes](CONTINUIDAD_PARA_AGENTES.md), que resume el contexto, las decisiones vigentes, el estado técnico y las verificaciones.

## Diseño principal aprobado

La página principal (`/`) muestra directamente **`IAjedrez_prototipo_interactivo.html`**, conservando su diseño, con desplazamiento independiente en Jugadas y variantes y en el cuerpo de respuestas, mientras el tablero permanece fijo. Este diseño es la base obligatoria para los próximos cambios: conservar distribución, colores, tipografía, espaciado y componentes; las futuras ediciones se harán sobre sus elementos.

La interfaz principal carga ahora **Mauricio0120 (783) — santoshglklklk (804)**, Chess.com, 26 de octubre de 2026, 5 minutos. Analiza las 19 decisiones de blancas con Stockfish real y contrasta la conversación aportada. [Guion de este recorrido](GUION_STOCKFISH.md).

- Escribe «¿Cuál fue mi error en esta partida?» o pulsa «Analizar mi partida». La primera revisión tarda alrededor de un minuto; las consultas posteriores reutilizan el análisis en memoria del servidor.
- Puedes preguntar por `9. Nd2` / `9. Cd2`, `9. Qf3` / `9. Df3`, el final tras `19…Rd2+` / `19…Td2+` y otras jugadas blancas concretas. Se admite la pregunta original con el PGN adjunto **de esta misma partida**. Un PGN distinto se rechaza explícitamente.
- La tabla muestra caídas estimadas, candidatas y evaluaciones desde blancas. Cadena permite volver al paso exacto; Aprende valida una candidata legal y la evalúa con el motor.
- Stockfish calcula; el tutor emplea **plantillas de alcance limitado**, sin LLM. Una consulta no reconocida se indica como no validada. Las etiquetas locales no equivalen a las clasificaciones de Chess.com.
- El PGN indica `0–1`, sin motivo de terminación. No se inventa abandono ni derrota por tiempo.

Usa el servidor local: el HTML ya requiere la API para cargar la partida. `/prototype` sirve la misma interfaz. La demo anterior de Timmy-t–Kuanynsh sigue en `/demo`, con su [guion de la entrevista](GUION_DEMOSTRACION.md) y sus respuestas preparadas. El laboratorio general permanece en `/lab`.

## Ejecutar en Linux

```bash
python3 -m venv venv
venv/bin/python -m pip install -r requirements-dev.txt
# Instala Stockfish desde el gestor de paquetes de tu sistema si falta.
# Si no está en PATH, indica el ejecutable:
export STOCKFISH_PATH=/usr/games/stockfish
venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

Abre http://127.0.0.1:8765. Stockfish 16 está instalado y probado en el equipo actual. No se distribuye el binario en el repositorio. No necesitas Ollama para este recorrido.

## Ejecutar (PowerShell)

```powershell
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
.venv/Scripts/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

Abre http://127.0.0.1:8765. La misma interfaz está disponible en `/prototype`.

## Stockfish y Ollama (laboratorio `/lab`)

Descarga y extrae [Stockfish](https://stockfishchess.org/download/). Configura en la misma terminal antes de iniciar el servidor:

```powershell
$env:STOCKFISH_PATH = 'C:\ruta\stockfish.exe'
$env:OLLAMA_MODEL = 'nombre-del-modelo-instalado'
```

Instala [Ollama](https://ollama.com), descarga el modelo elegido con `ollama pull NOMBRE` y ejecuta su servicio local. `ollama list` muestra los nombres instalados. La API usa `http://127.0.0.1:11434/api/chat`. La elección del modelo depende de RAM, GPU, licencia y calidad en español. Ollama es el runtime; la apertura y licencia de cada modelo se revisan por separado. No se incluyen ni descargan automáticamente ejecutables o pesos.

Sin Stockfish funcionan importación, navegación y movimientos legales. Sin Ollama funciona el motor, pero no el tutor. Los fallos muestran mensajes explícitos, sin respuestas simuladas.

## Implementado en el laboratorio `/lab`

- Importar línea principal de PGN estándar y cargar ejemplo.
- Movimientos legales con python-chess, enroque, captura al paso y promoción.
- Aprende: probar una variante, analizarla y volver sin modificar la partida.
- Motor UCI: tres variantes, profundidad y evaluación desde blancas; mate separado de centipeones. Búsqueda de 0,4 segundos por posición.
- Tutor con evidencia calculada en el servidor y consultas asociadas a posición y etapa.
- Guardar/restaurar estudio JSON: partida, variante activa y consultas. No hay guardado automático; las evaluaciones se recalculan.
- Cadena de cuatro etapas didácticas; no expone razonamiento interno del modelo.

## Plan para completar el producto

El recorrido principal ya compara las decisiones blancas de la partida precargada. Los siguientes puntos corresponden a generalizar el laboratorio a partidas arbitrarias.

1. Resumen automático de errores de toda la partida: comparar evaluación antes/después desde el jugador que mueve, tratar mates separadamente, calibrar umbrales, añadir progreso y cancelación. Actualmente se analizan posiciones, no se genera esa tabla.
2. Generar conclusiones estructuradas por etapa y preguntas hijas con historial conversacional. Actualmente las consultas son independientes y se conservan bajo su posición.
3. Completar tabla de consejos por jugada y catálogo verificado de referencias por concepto. Actualmente son orientaciones y recursos generales.
4. Árbol persistente de múltiples variantes, PGN con comentarios/variaciones y base de datos. Actualmente hay una variante activa y línea principal.
5. Pruebas con usuarios: comprender un error, resolver una duda y regresar, comparar alternativas. Medir éxito, errores, tiempo y comprensión; afinar teclado y accesibilidad.
6. Antes de publicar: autenticación, límites, colas del motor, privacidad, licencias y despliegue. Esta versión es para uso local en loopback.

La descripción suministrada de los artículos orienta la interacción; no equivale a una revisión de sus textos completos. Se conservan descomposición de tareas, contexto por jugada, divulgación progresiva y exploración reversible.

## Arquitectura y pruebas

`review.py`: análisis, comparación de candidatas y consultas del recorrido. `static/review.js`: comportamiento del diseño aprobado. `static/`: interfaz sin framework. `app.py`: validación, motor y tutor. El navegador no determina legalidad ni aporta evaluaciones confiables. Los textos generados se escapan. Stockfish usa un proceso acotado y un bloqueo para evitar cálculos simultáneos.

## Estudio local de mirada (opcional)

### Evaluación simplificada: N participantes, cinco tareas

Una sola entrada **Menú → Evaluación**, con tres pestañas: **Participantes**,
**Sesión** y **Resultados**. El cronómetro es independiente de KLM. Las herramientas
anteriores (Fitts, KLM, depuración, protocolo observado, exportaciones, guardado y
limpieza manual) se conservan en **Avanzado**, cerrado por defecto. Sin
`evaluation=1` no se carga este panel ni se modifica la interfaz normal.

```bash
IAJEDREZ_EVALUATION=1 venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

Abre `http://127.0.0.1:8765/?game=entrevista&evaluation=1&protocol=1&eyetrack=1&record=1`.
En Participantes pulsa **Nuevo participante**: se asigna P01, P02… P100… y solo
se piden edad y Elo aproximado opcionales. Acepta por separado los consentimientos,
calibra y comparte **esta pestaña** (también puedes rechazar cámara o grabación).
No hace falta recargar para la siguiente persona: conversación, revisados, bando,
selección, reloj y capturas se reinician en una sesión nueva sin tocar las anteriores.
La lista y los resultados se leen del servidor y sobreviven al cierre del navegador.

En Sesión, **Iniciar tarea N** / `Ctrl+Alt+S` inicia el cronómetro después de leer
el enunciado. T1 termina al abrir el primer ?? del bando evaluado, sin elegir color; T3 al enviar
la consulta del error y mostrar su respuesta; T4 con consulta de alternativa o
comparación y respuesta visible, o variante alternativa abierta; T5 al abrir otro
error pendiente. **T2 es manual**: pulsa **Terminar tarea 2** / `Ctrl+Alt+E` tras la
respuesta verbal. **Abandonar tarea** / `Ctrl+Alt+A` permite detener un bloqueo.
Sin límite de tiempo por defecto (configurable en Avanzado); recalibrar pausa el reloj.

**«Lograda» significa que completó la acción en la interfaz, no que comprendió la
explicación.** El resultado ✓/✗ se puede corregir en Resultados. Las correcciones
son registros adicionales auditables: no sobrescriben los originales y el listado,
la consulta de resultados y el resumen aplican el resultado corregido.

Después de T5, o de **Avanzado → Abandonar sesión**, se guardan automáticamente
JSON, CSV, los diez PNG, informe y vídeo original disponible. Espera **Guardado ✓**
antes de iniciar otra persona. Si falla, pulsa **Reintentar**; no se elimina el
material pesado hasta que el servidor confirme el respaldo completo. Entonces se
liberan automáticamente los fragmentos y las instantáneas de esa sesión en el
navegador y se conserva un registro ligero. No se borra nada del servidor.

En Resultados, **Ver vídeo con capas** abre el reproductor sin generar ni descargar
nada automáticamente. Activa **Punto de mirada** para el punto móvil o **Recorrido
numerado (fijaciones estimadas)** para los números y pulsa Reproducir. Puedes apagar
el calor para ver solo los puntos. Si quieres un archivo, usa **Vídeo con mirada**
o **Vídeo con recorrido numerado**: son descargas opcionales, no modifican el original.
Cerrar el reproductor devuelve a Resultados. No hace falta generar el calor primero.

También puedes abrir/exportar los PNG de calor y evolución por tarea y
**Generar vídeo con mapa de calor** desde el original almacenado en el servidor,
incluso tras limpiar IndexedDB o abrir otro navegador. No se codifica calor durante
las tareas ni se obliga a generarlo para confirmar el respaldo original. El mapa
global continuo y las descargas del servidor también están en Avanzado.

Guion, criterios, todos los atajos y cierre: [protocolo del moderador](docs/protocolo_evaluacion.md).

El servidor solo acepta guardado opt-in desde loopback y el mismo origen. Guarda
en `data/evaluaciones/<pid>/`; repeticiones en `<pid>/sesiones/<session_id>/`.
JSON, cuatro CSV, diez PNG e `informe.html` se acompañan de los vídeos disponibles.
El manifiesto distingue archivos faltantes y vídeos no disponibles; no fabrica
mirada ni vídeos si falta consentimiento o datos. Las repeticiones de PID crean
otro `session_id`; nunca sobrescriben una sesión previa. El registro manual con
PID personalizado (`^[A-Za-z0-9_-]{1,16}$`) sigue disponible en Avanzado.

Los controles del panel se excluyen de métricas y mapas (`data-evaluation-ui`).
En las nuevas sesiones automáticas, además, su rectángulo visible se sustituye
por fondo neutro **antes de codificar el vídeo**: no se graban enunciados ni reloj.
El contenido de la interfaz tapado por el panel no se reconstruye. Puedes cerrar
el panel y usar atajos para no tapar la interfaz.

```bash
venv/bin/python scripts/resumen_evaluacion.py
# Opcional: exclusiones, calidad y tarea
venv/bin/python scripts/resumen_evaluacion.py --excluir P03 P07 --solo-calibracion-ok --tarea 3
# Regresiones automáticas, con captura/cámara simuladas
venv/bin/python tests/run_evaluation_regressions.py
```

**Exportar resumen (CSV)** en Participantes genera el mismo `resumen_por_tarea.csv`
con todos los participantes del servidor (incluyendo las correcciones). Los tres
resúmenes del script admiten N participantes y sesiones repetidas. Los intervalos
bootstrap remuestrean medias por participante, no intentos correlacionados; con
menos de cinco participantes se marcan como poco fiables. Los atípicos se marcan,
no se eliminan. La mirada con calibración baja/desconocida no entra al agregado AOI.

**Límites y privacidad:** la webcam no garantiza precisión por casilla. El vídeo de
pestaña **no está anonimizado**: conserva consultas, textos y cualquier dato visible;
no incluye audio ni la imagen de webcam. Los datos se almacenan solo localmente,
en este navegador (localStorage/IndexedDB) y, al guardar, en el disco del servidor
loopback: no hay nube ni respaldo remoto. Protege el equipo y acuerda conservación
y eliminación. No se implementaron la ventana de moderador BroadcastChannel ni el
mapa agregado entre participantes (ambos opcionales).

### Evaluación integrada: Fitts, KLM y KLM-Fitts

**Mejoras de revisión:** las consultas sincronizan tablero previo a la jugada,
contexto y árbol, con flechas y variantes paso a paso. Hay explicaciones conceptuales,
ampliaciones sin repetir, revisados explícitos, selección de bando y resumen inicial.
Consulta [cambios, análisis del rival y pruebas](docs/MEJORAS_UX.md). Reinicia el
servidor y recarga con Ctrl+Shift+R después de actualizar.

**Iteración 2:** explicaciones causales con evidencia material, respuesta del PGN
separada de la del motor (flecha granate), sugerencias que avanzan según el historial,
un único «Profundizar» y etiquetas de consultas sin solapamientos.

**Grabación opcional y reproducción:** añade `&record=1` a la URL de evaluación
con `eyetrack=1`. Después de calibrar se solicita consentimiento para compartir
esta pestaña, sin audio ni webcam. Al finalizar aparece el reproductor con capas
de mirada, calor, cursor, clics y eventos, y exportaciones de vídeo/CSV.
Consulta [uso, permisos, sincronización y límites](docs/GRABACION_SESIONES.md).

**Recorrido numerado:** en el mapa final puedes elegir calor, recorrido de
fijaciones estimadas o ambos. Los números indican orden y el tamaño, duración.
Se exporta en PNG/CSV; el reproductor ofrece además capa y vídeo de recorrido.
Si no aparece la pestaña al compartir, prueba **Elegir desde la lista de pestañas**
en Chrome/Edge actualizado; no selecciones una ventana o pantalla completa.

**Mapa final de mirada:** al pulsar **Finalizar evaluación** se detiene la captura
y se abre el mapa sobre vistas registradas de IAjedrez, con filtros por sesión,
tarea y estado, resumen por regiones, opacidad y exportaciones PNG/CSV. No se muestra
durante las tareas. Consulta [uso, ponderación temporal, privacidad y límites](docs/MAPA_FINAL_MIRADA.md).

Disponible en `/?game=entrevista&evaluation=1&fitts=1&klm=1&eyetrack=1&debug=1&pid=P01`.
Abre **Menú → Evaluación IHC** para activar métodos independientemente, configurar
tareas y alternativas, consultar los seis paneles y exportar CSV/JSON. El diálogo
permanece cerrado durante las tareas; **Alt+Mayús+T** inicia/finaliza tareas manuales
preparadas. Los controles originales de mirada están en **Atención visual**.
Sin `eyetrack=1` se pueden evaluar Fitts/KLM sin cámara.

KLM-Fitts necesita ensayos previos con objetivos definidos, diversidad suficiente,
un ajuste aceptable y confirmación del perfil físico del dispositivo. No se generan
coeficientes ni resultados experimentales de ejemplo. Las predicciones se congelan
al iniciar la tarea y no se ajustan retrospectivamente con su propia ejecución.

Consulta [arquitectura, uso, fórmulas, criterios y limitaciones](docs/EVALUACION_IHC.md).
Pruebas nuevas: `node --test tests/test_evaluation.js` y
`venv/bin/python tests/ui_usability.py`.

La mirada se activa en el análisis con `?eyetrack=1` (por ejemplo, `http://127.0.0.1:8765/?game=entrevista&eyetrack=1&pid=TEST`) o explícitamente desde el panel de evaluación integrado. **Incluye `game=entrevista`** (o `mauricio`/`gemini`): sin `game`, `/` abre la portada, que no carga el seguimiento. Solicita consentimiento antes de pedir la cámara; WebGazer no se carga hasta activar este método. Necesita HTTPS o `localhost`/`127.0.0.1`. El video se procesa en el navegador y no se guarda ni transmite. Las vistas de la interfaz usadas por el mapa final sí se respaldan localmente, según el consentimiento. La descarga JSON/CSV original aparece con `debug=1` en **Menú → Evaluación IHC → Atención visual**; el overlay AOI opcional requiere `&aoi=1`. `Ctrl+Shift+K` recalibra. El antiguo `heatmap=1`/atajo H ya no muestra mapas en vivo: el mapa solo aparece después de finalizar. El botón para detener la cámara también está disponible sin `debug=1`.

### Iniciar el seguimiento en Linux

Desde la carpeta del proyecto (la instalación solo es necesaria la primera vez):

```bash
python3 -m venv venv
venv/bin/python -m pip install -r requirements.txt
venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

1. Abre `http://127.0.0.1:8765/?game=entrevista&eyetrack=1&pid=TEST&debug=1&aoi=1`. Cambia `TEST` por un identificador anónimo de participante.
2. Acepta el consentimiento y permite la cámara en el navegador. Usa luz frontal y mantén la cabeza centrada.
3. Mira cada uno de los nueve puntos, espera a que aparezca **Listo** (un segundo) y haz cinco clics **sobre el punto**, separados al menos 0,4 segundos. Los clics prematuros, demasiado rápidos o fuera del punto no cuentan. La vista previa permanece oculta y no intercepta clics. La recalibración usa el mismo procedimiento y admite hasta tres intentos por sesión.
4. Durante la validación, mira los cinco puntos tres segundos cada uno sin hacer clic: el primer segundo es de adaptación y solo los dos siguientes se miden. Si la calidad es baja, se muestra el error y la cantidad de muestras de cada punto; puedes recalibrar o continuar con esa advertencia. El umbral orientativo es el 5 % de la diagonal de la ventana, con máximo de 100 px. No garantiza precisión por casilla.
5. Usa la interfaz y descarga la sesión JSON y las muestras CSV desde **Eye tracking**, antes de cerrar o recargar.
6. Pulsa **Detener cámara / seguimiento** al terminar; detén el servidor con `Ctrl+C` en la terminal.

Con `debug=1`, **Ver calibración por punto** permite consultar el resultado también después de una calibración aceptada. El JSON exportado incluye las coordenadas, cantidad de muestras y error medio por punto (`calibracion.puntos`), además de los tiempos utilizados. Un error `null` indica que no hubo predicciones válidas en ese punto, no un error de cero píxeles. Estos ajustes evitan medir la transición entre puntos, pero no garantizan precisión con todas las cámaras o condiciones de iluminación.

Si aparece permiso denegado, habilita la cámara desde el icono junto a la dirección y recarga. Si está ocupada, cierra otras aplicaciones que la usen. No hace falta Stockfish para activar la cámara; sí para evaluar nuevas variantes.

WebGazer.js **3.5.3** está incluido localmente en `static/vendor/` para uso sin internet, con licencia **GNU GPL v3 o posterior** (`static/vendor/WEBGAZER-LICENSE.md`). Sus recursos de MediaPipe Face Mesh también se incluyen localmente (licencia Apache-2.0 en `static/vendor/mediapipe/LICENSE-2.0.txt`). No hay llamadas del eye tracking a servicios externos: sus recursos se sirven desde este servidor local. Los datos se mantienen en memoria y se respaldan periódicamente en el `localStorage` de este navegador; expórtalos con regularidad.

Pruebas de las funciones puras de eye tracking: `node --test tests/test_eyetrack.js`. Regresión en navegador con WebGazer simulado, sin cámara ni servidor: `venv/bin/python tests/ui_eyetrack.py` (requiere `requirements-dev.txt` y Google Chrome o Chromium de Playwright). Comprueba consentimiento, inicio, entrenamiento, recalibración, detención y permisos denegados. No sustituye la prueba manual con una cámara real: visita `/?game=entrevista&eyetrack=1&pid=TEST&debug=1&aoi=1`, acepta, calibra, valida y comprueba los cuatro rectángulos, la descarga JSON y el CSV.

```powershell
.venv/Scripts/python -m pip install -r requirements-dev.txt
.venv/Scripts/python -m pytest -q
node --check static/app.js
node --check static/eyetrack.js
node --test tests/test_eyetrack.js
node --test tests/test_ghost_suggestions.js
```

Autocompletado y opciones conversacionales: activados por defecto. Para el grupo sin ayuda, abre `/?game=mauricio&suggestions=0` (añade el `game` que quieras). Prueba manual de Tab, Escape, envío y contexto: [tests/MANUAL_GHOST.md](tests/MANUAL_GHOST.md). Los eventos se consultan en memoria con `window.__ghostLog.events` o se exportan con `window.__ghostLog.export()`; se respaldan opcionalmente en `localStorage`.

Verificación del recorrido principal:

```bash
venv/bin/python -m pytest -q
node --check static/review.js
venv/bin/python -m playwright install chromium --only-shell
# Con el servidor activo:
venv/bin/python tests/ui_review.py
```

El test UI envía la pregunta original y el PGN, consulta 9.Cd2 y 9.Df3, recorre la defensa del final, prueba candidatas con Stockfish y verifica retorno, desplazamiento y tablero fijo en escritorio y móvil. Las capturas se guardan en el directorio temporal del sistema.

Stockfish se verificó en el recorrido principal; Ollama sigue pendiente. Las dependencias usan rangos compatibles; generar un lock al validar el entorno de distribución.

Fuentes: [python-chess UCI](https://python-chess.readthedocs.io/en/latest/engine.html), [Ollama Chat](https://docs.ollama.com/api/chat). Stockfish y python-chess tienen licencias GPL; revisar obligaciones antes de distribuir. No se asignó licencia al código propio.


Documento de seguimiento: [Alcance y contexto pendiente](ALCANCE_Y_CONTEXTO.md).
