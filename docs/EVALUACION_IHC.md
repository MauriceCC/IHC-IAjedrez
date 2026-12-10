# Evaluación local: mirada, Fitts, KLM y KLM-Fitts

## Arquitectura inspeccionada y decisiones

El proyecto sirve una interfaz sin framework desde FastAPI. `/` sin `game` muestra
la portada; `/?game=entrevista`, `mauricio` y `gemini` muestran
`IAjedrez_prototipo_interactivo.html`. `static/review.js` crea controles dinámicos
y comunica el bloqueo de interacción mediante `#results[aria-busy]`.
`static/evaluation-ui.js` ya existía para **evaluación ajedrecística**, no para
usabilidad: se conserva sin cambios. Tampoco se cambian las API ni el motor.

La implementación previa de mirada separaba `eyetrack-core.js` (matemática) de
`eyetrack.js` (cámara, consentimiento, calibración, AOI y exportación), utilizaba
tiempos Unix ms, memoria y respaldo en `localStorage`. Los eventos de conversación
existentes se guardan separadamente en `iajedrez:ghostLog:<estudio>`.

Se mantiene esa arquitectura y no se añade una dependencia de gráficos ni un
servicio remoto:

| Archivo nuevo | Responsabilidad |
| --- | --- |
| `static/evaluation-bootstrap.js` | Carga opcional y ordenada de los módulos |
| `static/evaluation-core.js` | Funciones puras Fitts, regresión, KLM, alineación y CSV |
| `static/evaluation-capture.js` | Un único capturador delegado de puntero y teclado |
| `static/evaluation-store.js` | Creación, guardado y lectura de sesiones locales |
| `static/evaluation-session.js` | Reloj, métodos, tareas, condiciones, esperas y coordinación |
| `static/usability-ui.js` | Configuración, tablas, gráficos SVG y exportación |
| `static/evaluation.css` | Estilos limitados al diálogo del evaluador |
| `tests/test_evaluation.js` | Pruebas matemáticas y metodológicas |
| `tests/ui_usability.py` | Integración con la página y API reales; cámara simulada |

Archivos existentes modificados: el HTML principal (carga opcional),
`static/eyetrack.js` (puentes de sesión, reloj, pausa y limpieza),
`tests/ui_eyetrack.py` (simulación y regresión de calibración), y `README.md`.
La captura, consentimiento, calibración, métricas, mapa de calor y descargas
originales de mirada permanecen disponibles. Sus controles se alojan en
**Atención visual**, en vez de cubrir el menú o el área de trabajo. La vista previa
de cámara se oculta durante las tareas y puede verse en esa sección.

## Iniciar y utilizar

```bash
venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
```

Evaluación de puntero y teclado sin cámara:

```text
http://127.0.0.1:8765/?game=entrevista&evaluation=1&fitts=1&klm=1&pid=P01
```

Los tres métodos simultáneos, conservando descargas originales de mirada:

```text
http://127.0.0.1:8765/?game=entrevista&evaluation=1&fitts=1&klm=1&eyetrack=1&debug=1&pid=P01
```

No añadir `aoi=1` si no se quieren rectángulos de depuración. El antiguo mapa
en vivo se sustituyó por el [mapa final de mirada](MAPA_FINAL_MIRADA.md): `heatmap=1`
ya no activa una superposición durante las tareas.
Sin `evaluation=1` ni `eyetrack=1` no se cargan los módulos de usabilidad.
`eyetrack=1` por sí solo sigue iniciando el consentimiento de mirada; no activa
Fitts ni KLM por defecto. Los parámetros indican métodos habilitados, no resultados.

1. Usa un identificador anónimo de participante y obtén su consentimiento para
   la evaluación. La cámara tiene además su consentimiento explícito habitual.
2. Abre **Menú → Evaluación IHC**. En **Resumen general**, activa/desactiva
   cada método por separado. Registra el perfil físico del dispositivo y confirma
   las condiciones **antes** de recoger ensayos para KLM-Fitts.
3. En **KLM**, crea nombre y descripción; justifica dónde colocas M/H. Elige
   inicio/final manual o por clic en un selector CSS. La finalización también puede
   producirse al terminar un bloqueo explícito de los controles (R), útil para
   consultas que deben esperar una respuesta. Introduce secuencias como
   `M + P + B + P + B + R` y tiempos por operador. Añade métodos alternativos.
   Los totales se calculan al editar y aparecen en la tabla al guardar.
4. Selecciona tarea y método y pulsa **Preparar tarea**. Cierra el diálogo.
   **Alt+Mayús+T** inicia/finaliza una tarea manual sin acceder al panel.
   Las condiciones por clic se disparan automáticamente en el elemento definido
   o en un descendiente. El clic de inicio y el de finalización pertenecen a la
   tarea; un movimiento anterior al inicio no pertenece a esa ejecución.
5. Para ensayos Fitts operacionales, define en **Ley de Fitts** un selector
   conocido de antemano, por ejemplo `#next`. Usa la interfaz normalmente y cambia
   el objetivo entre ensayos cuando corresponda. **Volver a tareas naturales**
   elimina el objetivo predefinido. No clasifiques retrospectivamente objetivos
   naturales como ensayos controlados.
6. Para KLM-Fitts, recoge ensayos previos con varios D/W. Configura las geometrías
   de los P del método **antes de iniciar la tarea**. El botón de copia usa las
   últimas selecciones operacionales en orden; verifica que representan el método
   planeado, no una secuencia distinta. Si no son representativas, no utilices esa
   copia. El JSON permite especificar otras geometrías conocidas del mismo contexto.
7. Mantén el diálogo cerrado durante las tareas. Sus acciones, la calibración y
   los controles de cámara no se capturan como actividad del participante. Si lo
   abres durante una tarea, se registra una interrupción: el tiempo no se descuenta
   artificialmente y la ejecución no se utiliza en los promedios comparativos.
8. Consulta **Actualizar resultados** y las seis secciones. Exporta antes de
   cerrar y pulsa **Finalizar sesión y detener captura** cuando termines.

Desactivar KLM con una tarea activa la marca interrumpida. Desactivar mirada la
pausa y deshabilita sus pistas de vídeo; se puede reactivar. El botón original
**Detener cámara / seguimiento** es definitivo para esa sesión: para volver a usar
la cámara después de detenerla, inicia otra sesión recargando la página.

### Configuración reutilizable

Exportar tareas guarda sus IDs y métodos para reutilizarlos con otros participantes.
Importarlas permite comparar la **misma** tarea/método entre sesiones del mismo
navegador. Crear tareas nuevas con nombres iguales pero IDs diferentes no las
fusiona. Se pueden importar sesiones exportadas en otro navegador para comparación;
no se sobrescriben IDs de sesión ya almacenados ni la sesión activa.

Ejemplo de **configuración**, no de datos experimentales:

```json
{
  "id": "navegar-jugada-v1",
  "name": "Avanzar una jugada",
  "description": "M antes de la unidad rutinaria; el método comienza con la mano en el ratón, por lo que no añade H.",
  "start": {"type": "manual"},
  "end": {"type": "click", "selector": "#next"},
  "times": {"K": 0.28, "B": 0.20, "P": 1.10, "H": 0.40, "M": 1.35, "R": 0},
  "methods": [
    {"id": "mouse", "name": "Ratón", "sequence": "M + P + B", "pointing": []},
    {"id": "keyboard", "name": "Teclado", "sequence": "M + K", "pointing": []}
  ]
}
```

Si un método termina por teclado, define una finalización manual o una condición
apropiada para ese método en otra versión de la tarea. No supongas que el teclado
produce un clic de ratón. Las condiciones de inicio/final pertenecen a la tarea.
Se rechaza modificar una configuración que ya tiene ejecuciones: crea una nueva
versión con otro ID para conservar la comparabilidad histórica.

## Fórmulas y criterios de Fitts

Coordenadas y distancias: **píxeles CSS**, no píxeles físicos de la cámara/pantalla.

* Centro del objetivo `c = (left + width/2, top + height/2)`.
* `D = hypot(c.x − start.x, c.y − start.y)`.
* Para el vector unitario de aproximación `(ux, uy)`, se usa la cuerda central del
  rectángulo: `W = min(width/abs(ux), height/abs(uy))`, omitiendo las divisiones por
  cero. Es un ancho **geométrico direccional**, no el ancho empírico
  `We = 4,133 × SD` de las coordenadas finales. Objetivos girados/irregulares se
  aproximan por su caja rectangular.
* `ID = log2(1 + D/W)`.
* `MT = a + b × ID`, por mínimos cuadrados con intercepto. MT, a y b usan segundos
  (b: segundos/bit). `R² = Sxy²/(Sxx × Syy)` cuando existe variación suficiente.
* Residuo = `MT observado − MT predicho`.
* Throughput descriptivo por selección = `ID / MT observado en segundos`;
  por elemento se presenta su media aritmética. Se excluyen fallos e inválidas.
  **No es throughput efectivo ISO 9241-9**, ni usa ID efectivo ajustado por errores.

### Inicio del movimiento y calidad

El registro delegado utiliza `pointermove` de ratón, el clic completo y la geometría
viva del objetivo. El recorrido real suma las distancias entre eventos de puntero
recibidos y el punto final del clic, no solo el segmento recto.

* Tras una pausa de al menos **180 ms**, el inicio temporal es la primera muestra
  de movimiento que llega; el intervalo inmóvil anterior no se añade a MT.
* Se requiere recorrido de al menos **3 px**, duración de **60–5000 ms** y clic a
  no más de **350 ms** del último movimiento.
* Scroll, zoom, resize, salida del puntero, pérdida de foco y visibilidad reinician
  el segmento. Un clic sin nuevo movimiento identificable se conserva como inválido.
* Los objetivos predefinidos se comprueban geométricamente entre inicio y clic;
  desplazamientos del objetivo invalidan la muestra. Un clic fuera de un objetivo
  predefinido se registra como fallo y se excluye del ajuste.
* Sin objetivo previo, el elemento seleccionado solo se conoce al hacer clic:
  la muestra es **estimada**, nunca un ensayo controlado. Sin inicio o geometría
  utilizables, la muestra es **inválida**, con todos sus motivos.

No se declara que estos umbrales separen de manera perfecta búsqueda visual y
preparación mental: no son observables directamente. Los movimientos durante una
búsqueda y las pequeñas pausas pueden contaminar MT. Los tiempos totales de tarea
no se utilizan como tiempos motores Fitts.

El gráfico descriptivo puede incluir selecciones naturales estimadas. Los modelos
que habilitan KLM-Fitts se ajustan **solo** a objetivos predefinidos, acertados y
válidos, separados por participante, perfil de dispositivo, viewport, DPR, escala y
resolución. Criterios operacionales: **n ≥12**, **≥4 ID distintos** redondeados a
0,1 bits, **rango ≥1 bit**, **a ≥0**, **b >0**, **R² ≥0,50**. Si no se cumplen,
se informa el motivo; no hay coeficientes por defecto ni extrapolación.
Estos criterios son filtros exploratorios, no una prueba de validez estadística.

## Variante KLM y comparación

Variante explícita **K+B**: K = tecla principal; B = clic completo, por separado.
Referencias iniciales: K 0,28; B 0,20; P 1,10; H 0,40; M 1,35 s; R configurable
(0 significa sin espera prevista, no una medición). Cada método importado puede
añadir `times` para sobreescribir los tiempos de la tarea.

* K se cuenta sin guardar `event.key`, códigos de caracteres, valores ni textos.
  Los modificadores aislados no añaden K: una combinación se registra al pulsar
  su tecla principal. Se conservan categoría y repetición. No se registran teclas
  en contraseñas, campos identificados como sensibles o `[data-sensitive]`.
* B procede de un clic completo real. Una activación por teclado/tecnología de
  asistencia con `detail=0` se conserva como activación, **no se inventa un B**.
* P es un movimiento asociado a una selección, con calidad de su detección;
  no se emite un operador por cada `pointermove`.
* **M y H se declaran en el método, nunca se infieren** de una pausa o de alternar
  eventos. Coloca M al preparar una unidad cognitiva/decisión rutinaria; no delante
  de cada tecla/clic ni dentro de una secuencia ya preparada. Justifica la elección.
* R observado procede del bloqueo explícito de controles (`aria-busy` del recorrido
  principal), no de cualquier `fetch`. Se unen intervalos solapados y se recortan
  a los límites de la tarea. Un intervalo en curso se conserva como pendiente en
  los respaldos y como parcial al finalizar la sesión.

Se suma el coste de los operadores esperados. Las acciones adicionales/omitidas se
calculan con alineación por inserción/eliminación de **K/B/P**; M/H y R no se
presentan como acciones físicas detectadas. La secuencia observada completa y los
elementos utilizados también quedan disponibles.

* Diferencia absoluta = `abs(real − estimado)`.
* Diferencia porcentual firmada = `(real − estimado)/estimado × 100`; no se divide
  por cero si el estimado es 0.
* Razón estimado/real: indicador descriptivo, no una puntuación de usabilidad.
* Promedios por ID de tarea, método, participante y condiciones de captura: solo ejecuciones completadas,
  sin interrupciones de evaluación/foco/condiciones. El scroll normal no elimina
  una ejecución de los promedios clásicos, pero invalida su variante geométrica.

KLM modela tareas rutinarias conocidas por usuarios experimentados, sin errores.
Exploración, aprendizaje, dudas ajedrecísticas, correcciones, scroll no modelado,
pegar texto, IME y tecnologías de asistencia requieren interpretación o un modelo
distinto. **Una diferencia de tiempo no demuestra un problema de usabilidad.**

## KLM-Fitts

Reemplaza cada P por `a + b × log2(1 + Dᵢ/Wᵢ)`, manteniendo los demás costes.
Requiere un ajuste operacional aceptable **antes del inicio de la tarea**, perfil
físico confirmado por el evaluador, geometría previa de cada P, contexto idéntico e
ID dentro del rango observado. No se habilita usando solo datos naturales.

Las estimaciones clásica/híbrida y el modelo se congelan al iniciar cada ejecución.
Los datos de esa ejecución no entrenan retrospectivamente su propia predicción.
Cambios de resolución, zoom o scroll durante la tarea invalidan la variante híbrida.
El navegador no puede verificar DPI, aceleración, precisión física, latencia de
dispositivo ni que se utilizó el mismo ratón: la confirmación es responsabilidad
del evaluador. Se necesita validación independiente con ensayos reservados; un R²
alto de entrenamiento por sí solo no garantiza capacidad predictiva.

## Sesiones, almacenamiento, privacidad y exportación

Una sesión tiene UUID nuevo, participante, inicio Unix ms, final nullable,
métodos, condiciones, tareas, ejecuciones, selecciones Fitts, acciones y eventos.
Se ancla `performance.now()` a un tiempo Unix compartido por la mirada y la nueva
captura. Los registros incluyen sesión/tarea/ejecución/método cuando corresponde;
fuera de una tarea esos campos son null, no se inventa una asignación.

* Nuevas sesiones: `localStorage["iajedrez:evaluation:<UUID>"]`, respaldo cada 10 s
  y al cambiar configuraciones/límites de tareas/exportar/cerrar.
* Se conservan las claves originales de mirada y conversación. El JSON integrado
  incorpora también la exportación original de mirada.
* No se reanuda silenciosamente una sesión anterior ni se borra al iniciar otra.
  Un cierre normal marca la tarea activa incompleta. Un fallo abrupto puede dejar
  una sesión activa sin cierre y una tarea en curso con `end_t=null`: no se genera
  un tiempo real ni un éxito para esas tareas.
* Los errores de cuota/almacenamiento bloqueado se muestran en el panel. No se
  truncan silenciosamente las muestras Fitts/KLM; exporta y gestiona el almacenamiento.
  La mirada conserva su respaldo propio, pero ya no trunca silenciosamente el
  registro a 40 000 filas. Las vistas estáticas se respaldan aparte en IndexedDB.
* Se capturan delegadamente los controles dinámicos. Los listeners de captura
  utilizan un único `AbortController`; se abortan al desactivar ambos métodos o
  cerrar. La mirada desconecta sus observers/listeners al detenerse. Los controles
  de exportación siguen utilizables después de terminar.
* No se pinta ni se escribe almacenamiento en cada movimiento del puntero. Los
  resultados se actualizan al abrir/cambiar sección o pulsar Actualizar; no se
  sustituye un formulario mientras se edita.
* No se añade telemetría de red. Los identificadores de controles se basan en ID,
  atributos semánticos existentes o ruta DOM; las consultas de usuario mostradas
  en botones se etiquetan genéricamente en la captura nueva. La exportación de
  mirada/conversación existente puede contener sus propios eventos: revísala antes
  de compartir. La anonimización de una conversación completa no se garantiza.

CSV: Fitts original/procesado (también columnas x/y/rect/viewport/resolución planas),
por elemento, modelos, acciones originales, operadores por tarea, resultados
KLM/KLM-Fitts y promedios por participante. JSON: sesión completa o configuraciones
de tareas reutilizables. Se escapan comillas y se neutralizan textos que una hoja
de cálculo podría interpretar como fórmulas. Nunca se añaden muestras de ejemplo
a una sesión de evaluación.

## Verificación

```bash
node --test tests/test_evaluation.js tests/test_eyetrack.js
venv/bin/python tests/ui_eyetrack.py
venv/bin/python tests/ui_usability.py
venv/bin/python -m pytest -q
```

Las pruebas de navegador requieren `requirements-dev.txt` y Google Chrome instalado
o Chromium de Playwright. `ui_usability.py` sirve la página/API reales mediante
TestClient, simula únicamente WebGazer/cámara y genera movimientos/clics reales
del navegador en un contexto de prueba separado. Comprueba captura simultánea,
exclusión de calibración, reloj, ajuste con objetivos conocidos, KLM e híbrido,
límites automáticos/manuales, R, privacidad, toggles sin duplicación, formularios,
paneles, exportaciones, persistencia y limpieza. Sus datos son exclusivamente
fixtures de prueba, no resultados experimentales del proyecto.

La precisión de webcam y el comportamiento de hardware real requieren pruebas
manuales con los participantes. No se incluyen resultados experimentales reales,
validación ISO, intervalos de confianza ni validación predictiva externa.

Resultado de la verificación de esta implementación:

* `node --test tests/test_*.js`: **34 aprobadas** (21 nuevas de evaluación,
  siete de mirada y seis de sugerencias existentes).
* `venv/bin/python tests/ui_eyetrack.py`: **aprobada**.
* `venv/bin/python tests/ui_usability.py`: **aprobada**, incluida la captura
  conjunta, ajuste híbrido, límites de tareas por clic/fin de R, privacidad,
  exportación, error de cuota, sesión incompleta y limpieza.
* `venv/bin/python -m pytest -q -rs`: **33 aprobadas, ocho omitidas** por no
  estar disponible Stockfish; una advertencia de deprecación de TestClient/httpx.
* `git diff --check`: sin errores de whitespace.
