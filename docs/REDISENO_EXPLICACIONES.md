# Explicaciones semánticas en una línea temporal

## Inspección y alcance

La interfaz principal es HTML/CSS/JavaScript sin framework. `static/review.js`
coordina preguntas, respuestas, variantes, formularios, contexto y relaciones con
jugadas. `static/chat-intents.js` detecta intenciones y compone plantillas locales;
`review.py`, `interview.py` y `gemini.py` también devuelven párrafos y variantes
respaldados por el análisis disponible. El laboratorio con Ollama es otro recorrido:
no se ha sustituido su prompt ni se ha añadido un LLM a la interfaz principal.

El problema no era solo CSS: `responseSteps()` cortaba cada párrafo por signos de
puntuación y presentaba cada fragmento como un «Paso N». Además, una pregunta que
pedía causa y alternativa podía generar dos veces la candidata y su continuación.
Los formularios de cada fragmento se mostraban siempre. El esquema público de la
API limitaba el índice de sección a 0–3 aunque el frontend podía crear más.

Antes del cambio, las conversaciones principal y secundarias solo estaban en
memoria (`threads` y `stepChats`); los respaldos existentes correspondían a progreso,
telemetría conversacional y evaluación, no a la conversación completa.

No se han cambiado la representación del tablero, el historial de jugadas, los
motores, los informes precargados ni los módulos de captura/cálculo de mirada,
Fitts y KLM.

## Cambios funcionales

### Descomposición según el contenido

`static/explanation-core.js` implementa la transformación en unidades semánticas:

* No divide frases por puntuación. Un párrafo con varias frases puede constituir
  una explicación coherente completa.
* Las intenciones realmente procesadas aportan metadatos `contributions` con sus
  índices de párrafos. Se agrupan por propósito informativo, no por operación interna.
* Solo se muestran secciones con contenido. Una consulta sobre valores materiales
  produce una sección; una consulta sobre evaluación, alternativa y continuación
  puede producir tres. Una consulta más compuesta puede producir más de cuatro.
* No se exige un número de secciones. Se respetan también secciones estructuradas
  que ya vengan con la respuesta.
* Las respuestas de los recorridos Python, que siguen devolviendo párrafos, usan
  un adaptador conservador por prefijos/contenido. Los encabezados explícitos de
  temas, por ejemplo «16.e4 · abrir el centro», se incorporan a títulos descriptivos
  sin convertirse en una sección vacía independiente.
* Se eliminan duplicados textuales visibles, pero se conservan todos sus índices
  de procedencia. La composición local evita generar repetidamente la variante
  cuando coinciden las intenciones de explicación y alternativa.

No se sintetizan diagnósticos tácticos nuevos ni se atribuyen intenciones al jugador.
Los textos siguen procediendo de plantillas y evidencia existentes. Esta es una
descomposición determinista adecuada al alcance limitado del tutor, no comprensión
semántica general mediante un modelo de lenguaje.

`answer.sections` contiene `id`, `kind`, `title`, `paragraphs` y `provenance`.
Se conservan los campos originales `paragraphs`, `lines`, `supported`, `source`,
`engine`, `generated_at` y las relaciones con jugadas. Las referencias de evidencia
añadidas solo apuntan a filas `played`/`best` del informe disponible.

El índice `ReviewQuestion.step` ahora admite cualquier entero no negativo; se
mantiene por compatibilidad. **No se modifica** `Question.step` del laboratorio:
sus etapas internas siguen siendo un concepto diferente a las secciones visibles.

### Representación continua

`static/explanation-timeline.css` se limita al contenido de las explicaciones:

* Línea vertical fina y nodos pequeños, sin encabezados rectangulares numerados.
* Jerarquía por títulos, tipografía, proximidad y espaciado.
* Sin `secondary-box`, tarjetas por sección, bordes repetidos ni fondos anidados.
* Las variantes reales del informe se abren con las funciones de navegación y
  validación ya existentes. Un enlace identifica su respuesta propietaria, aunque
  esté seleccionada otra conversación.
* Los recursos de aprendizaje siguen disponibles y su contenedor se presenta
  sin apariencia de tarjeta dentro del flujo de explicación.
* La procedencia se consulta con un disclosure discreto, también sin `debug=1`.
* Se elimina la escritura artificial palabra a palabra: el texto preparado se
  muestra completo, sin fingir etapas de generación ni desplazar continuamente
  los controles durante la lectura/evaluación.

Se mantienen los colores y variables de IAjedrez. Los estilos anteriores se
conservan para otros recorridos; no se ha rediseñado `/demo` ni el laboratorio.

### Profundizar y ramificaciones

Cada sección tiene una acción siempre visible **Profundizar**. La activación:

1. Abre únicamente su campo de pregunta y las sugerencias relacionadas.
2. Lleva el foco al campo; al cerrar, devuelve el foco al botón.
3. Conserva el borrador y estado de apertura de otras secciones.
4. Enlaza la respuesta secundaria a `threadId`, `sectionId`, índice compatible,
   título, pregunta original y jugada de origen.
5. Representa cada subconsulta mediante un `details/summary` nativo: puede
   abrirse/cerrarse por teclado y conserva su estado independientemente.

Las ramas quedan a una sola profundidad visual, incluso si su respuesta tiene
varios propósitos. No se construye una sucesión recursiva de tarjetas o sangrías.
El usuario puede consultar varias secciones sin perder el contexto de la partida.
Una jugada explícita nueva puede explorarse sin borrar la asociación con la
pregunta/sección originales.

El campo principal, autocompletado, Tab/Escape, relaciones de consultas con jugadas,
práctica y retorno de variantes permanecen disponibles. Los nodos son decorativos;
los títulos, nombres accesibles, `aria-expanded`, `aria-controls`, foco visible y
regiones de respuesta aportan información sin depender del color ni del hover.

## Persistencia e identificadores

`static/conversation-store.js` añade respaldo local versionado:

```text
iajedrez:conversation:v2:<estudio>:<firma-PGN>
```

Se guardan respuestas originales y secciones, subconsultas, relaciones, borradores,
disclosures y contexto. El PGN completo del respaldo se verifica al cargar: la
firma por sí sola no autoriza mezclar partidas. Se recuperan los contadores desde
los IDs para no reutilizar identificadores tras una recarga.

Formatos ajenos, corruptos o de otra partida no se sobrescriben. Si falla la cuota,
se informa y la conversación continúa en memoria. El reinicio explícito y
confirmado de la conversación guarda el estado vacío solo para ese estudio/PGN.
No se borran claves de progreso, evaluación, mirada o conversación de otros estudios.
Las preguntas y borradores se guardan localmente como parte de la conversación;
no deben confundirse con el registro de teclado de las evaluaciones, que no guarda
texto introducido. La persistencia no constituye cifrado ni anonimización.

Se conservan `#results`, `#question`, `#ask-form`, `#first/#prev/#next/#last`,
`data-aoi`, `data-thread`, `data-ask-step`, `data-step-ply` y los IDs
`step-ask-<thread>-<index>`. Se añaden IDs deterministas para Profundizar, envío,
variantes y ramas. El `sectionId` semántico evita que las relaciones dependan
exclusivamente de la posición de una frase. Las secciones ya guardadas no se
recalculan al expandir, navegar o recargar.

**Para estudios IHC:** abrir Profundizar introduce una acción real adicional y
cambia el flujo esperado respecto al diseño anterior. Versiona las tareas/métodos
KLM al comparar diseños; no interpretes automáticamente esa diferencia como un
error. La instrumentación continúa observando los mismos eventos del navegador y
el mismo `aria-busy` del panel. Los registros de aclaración conservan sus nombres
compatibles, pero ahora se refieren a secciones semánticas abiertas bajo demanda,
no a fragmentos de frases presentados automáticamente.

## Principios de PromptChainer conservados

Referencia: Wu et al. (2022), *PromptChainer: Chaining Large Language Model Prompts
through Visual Programming*, CHI Extended Abstracts,
<https://doi.org/10.1145/3491101.3519729>.

El diseño toma los principios indicados para este proyecto; no reproduce el editor
visual del artículo ni afirma haber validado experimentalmente una equivalencia:

* **Transparencia:** contenido atribuible al tutor/motor, referencias de evidencia,
  procedencia consultable y límites visibles. No se muestran razonamientos internos
  inventados ni se presenta texto de plantilla como un LLM en vivo.
* **Modularidad:** unidades con un propósito informativo propio, identificador y
  contexto consultable; captura de intención y presentación quedan separadas.
* **Encadenamiento:** pregunta → intenciones/evidencia → explicación → consultas
  relacionadas → variantes, conservando relaciones y procedencia.
* **Control:** apertura explícita, preguntas independientes, ramas contraíbles,
  navegación reversible y conservación de borradores/contexto.

Las etapas técnicas no se convierten obligatoriamente en «pasos» del usuario.
La línea temporal es una representación de explicaciones interactivas, no una
visualización literal del grafo interno ni una exposición de cadena de pensamiento.

## Archivos y verificación

Nuevos:

* `static/explanation-core.js`
* `static/conversation-store.js`
* `static/explanation-timeline.css`
* `tests/test_explanations.js`
* `tests/test_explanation_api.py`
* `tests/ui_timeline.py`
* Este documento.

Modificados: `static/chat-intents.js`, `static/review.js`, el HTML principal,
`app.py` (solo el índice público de sección), README y continuidad. Se adaptaron
los tests UI antiguos al disclosure y a la estructura semántica; también se
actualizaron aserciones antiguas de selectores de contexto que ya no existían.
La prueba IHC separa sus ensayos de ajuste de una muestra inicial deliberadamente
rápida, evitando que ese outlier haga fluctuar el resultado del fixture. No se
relajó ningún criterio del modelo productivo.

```bash
node --test tests/test_*.js
venv/bin/python -m pytest -q
venv/bin/python tests/ui_timeline.py
venv/bin/python tests/ui_usability.py
venv/bin/python tests/ui_eyetrack.py
```

Las pruebas de navegador usan Chrome/Playwright y la página real. `ui_timeline.py`
sirve la API mediante TestClient y comprueba secciones variables, eliminación de
fragmentación/repeticiones, teclado, ramas independientes, cambio de jugada,
recarga, IDs, variantes de otra respuesta, móvil y separación por estudio.
`ui_usability.py` comprueba la captura simultánea de mirada/Fitts/KLM con cámara
simulada. No implica validación de precisión de cámara con hardware real.

Para ver el resultado, reinicia el servidor si ya estaba ejecutándose (cambió el
esquema Python de secciones), abre `/?game=entrevista` y recarga con Ctrl+Mayús+R.
Prueba «¿Cuánto valen las piezas?» y «¿Por qué 16. e4 fue un error y qué alternativa
era mejor?». No hay que activar parámetros nuevos para utilizar la línea temporal.

Resultado de verificación:

* **46 pruebas JavaScript aprobadas**, incluidas 12 nuevas de composición,
  procedencia, cantidad variable, deduplicación y persistencia.
* **35 pruebas Python aprobadas; ocho omitidas** por falta de Stockfish.
* `ui_timeline.py`, `ui_usability.py` y `ui_eyetrack.py`: aprobadas.
* Regresiones existentes `ui_task1_mock.py`, `ui_task2_3_mock.py` y
  `ui_evaluation.py`: aprobadas con servidor local temporal.
* `ui_review.py` y `ui_interview.py`: omitidas por falta de Stockfish; sus
  expectativas visuales se adaptaron al nuevo disclosure.
* `git diff --check`: sin errores. Capturas inspeccionadas en escritorio
  (1440×1000) y móvil (390×844), guardadas en `/tmp/opencode/`.

Pendiente: evaluación con participantes reales del nuevo flujo y verificación
manual con cámara física. Las pruebas no demuestran por sí solas una mejora de
usabilidad ni replican los resultados experimentales del artículo.
