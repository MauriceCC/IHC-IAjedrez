# Mapa final de mirada por sesión, tarea y vista

## Recorrido numerado (scanpath)

En el visor final, **Capas** permite elegir **Solo mapa de calor**, **Solo recorrido
numerado** o **Calor + recorrido numerado**. Los círculos numerados representan
**fijaciones estimadas**, no clics ni cada muestra de WebGazer. El número es el
orden global de la sesión; los filtros pueden dejar saltos en esa numeración.
El tamaño del círculo aumenta con la duración (con un límite visual) y las flechas
indican la transición entre agrupaciones consecutivas compatibles.
Cuando varias visitas caen en el mismo punto, se separan **solo las etiquetas**
numéricas con guías punteadas; los círculos mantienen las coordenadas registradas.

La estimación en `static/gaze-scanpath.js` agrupa intervalos de mirada válidos del
analizador existente. Mantiene una agrupación mientras la dispersión
`(máximo X − mínimo X) + (máximo Y − mínimo Y)` no supere **100 píxeles CSS**;
acepta agrupaciones con al menos **150 ms** observados. El centro se pondera por
duración, no por cantidad de muestras. Los parámetros son heurísticos y no están
validados como detección profesional de fijaciones con webcam.

Un cambio de vista, tarea, ejecución o segmento, una muestra excluida o un hueco
interrumpe la continuidad. No se inventa duración final ni se unen revisitas a una
vista como si fueran un recorrido continuo. El resumen **General por regiones**
deshabilita el recorrido: no tiene sentido unir posiciones entre contenidos distintos.

La opacidad afecta al calor; los números mantienen contraste. **Mostrar mapa**
oculta ambas capas. **Descargar PNG** incluye las capas seleccionadas y una nota
de estimación; **Descargar fijaciones estimadas CSV** exporta los resultados de
la vista/tarea seleccionadas con IDs, centro, inicio/fin, duración y umbrales.
El CSV original de mirada sigue disponible y sin transformar.

También existe una capa independiente de recorrido numerado en el reproductor,
con exportación de vídeo. En reproducción se calcula solo con datos hasta el
instante visible: una agrupación aparece al superar 150 ms y puede crecer, sin
utilizar miradas futuras para situar su centro. El cálculo se actualiza hasta
10 veces/s y solo durante reproducción/exportación, nunca durante las tareas.

## Uso

Inicia IAjedrez de la forma habitual y abre, por ejemplo:

```text
http://127.0.0.1:8765/?game=entrevista&evaluation=1&eyetrack=1&fitts=1&klm=1&pid=P01
```

1. Acepta el consentimiento y realiza la calibración/validación existentes.
2. Realiza las tareas con los paneles del evaluador cerrados. **No aparece ningún
   mapa de calor durante la evaluación**, aunque la URL antigua incluya `heatmap=1`.
3. Abre **Menú → Evaluación IHC → Resumen general → Finalizar evaluación**.
4. Se detienen mirada, captura Fitts/KLM y observadores de vistas. Aparece
   automáticamente el visor del mapa sobre una vista registrada de IAjedrez.
5. Selecciona sesión, tarea y vista/estado. Ajusta opacidad, oculta/muestra la capa
   o cambia a **General por regiones**. Los controles se pueden contraer.
6. Exporta **PNG: interfaz + mapa** y **mirada original CSV**. El PNG incluye
   leyenda, identificadores, calibración, muestras, atención y opacidad.
7. Cierra la visualización para volver a la aplicación sin modificar el tablero.
   Puedes volver a abrirla en **Atención visual → Ver mapa final de mirada**.

Para revisar una implementación actualizada, inicia una sesión nueva con una
recarga completa (Ctrl+Mayús+R). Las sesiones anteriores sin metadatos de vista no
se proyectan sobre la pantalla actual como si fueran datos compatibles.

## Solución utilizada y arquitectura

Se utiliza una solución equivalente a heatmap.js: un kernel gaussiano temporal
renderizado con Canvas 2D. No requiere CDN, servicios externos ni paquetes nuevos.

Archivos nuevos:

| Archivo | Responsabilidad |
| --- | --- |
| `static/gaze-heatmap-core.js` | Selección válida, integración temporal, densidad, paleta y CSV |
| `static/gaze-views.js` | Estado, coordenadas de contenedores, vistas estáticas y IndexedDB |
| `static/gaze-heatmap-ui.js` | Visor final, filtros, leyenda y exportación PNG/CSV |
| `static/gaze-heatmap.css` | Controles y superposición posteriores a la sesión |
| `tests/test_gaze_heatmap.js` | Cálculos, calidad y exclusión de registros incompatibles |
| `tests/ui_gaze_heatmap.py` | Integración real de UI/API con cámara simulada |

Se reutiliza el **único** `setGazeListener` de `eyetrack.js`. Se amplían sus filas,
sin añadir un segundo capturador ocular ni alimentar el mapa con eventos de clic.
El reloj sigue siendo el monotónico común de `IHCEvaluation`. La secuencia de
puntos, tiempos y entrenamiento de calibración no se modifican.

Se conectan el cierre de `evaluation-session.js`, la carga opcional del bootstrap
y los controles de `usability-ui.js`. `review.js` únicamente añade un getter de
estado de solo lectura: no cambia jugadas ni navegación para recrear el mapa.
Los cálculos Fitts/KLM no se modifican; sus listeners se limpian al finalizar
igual que antes. `eyetrack-core.js` ya no usa filas marcadas explícitamente inválidas
en sus métricas compatibles. La fórmula temporal específica del mapa se mantiene
separada y explícita.

## Coordenadas y contenido dinámico

Las muestras guardan:

* `session_id`, tarea, ejecución, método y tiempo Unix ms.
* `raw_x/raw_y`: predicción original recibida; `x/y`: coordenadas suavizadas usadas
  por la captura existente y por la visualización. No son coordenadas del ratón.
* Fase, validez, motivo de invalidez, segmento de seguimiento y calibración aplicable.
* `view_id`: referencia a viewport, DPR/zoom, scroll del documento y de contenedores,
  estado de interfaz y geometría de las regiones visibles.
* Contenedor, coordenadas locales y coordenadas de contenido. Por ejemplo:
  `content_y = y_viewport − rect.top + scrollTop`.

Las regiones son lista de jugadas, tablero, respuestas, entrada y «otro». Se
recortan los rectángulos por el viewport y por los contenedores con overflow; no
se asigna mirada a contenido que queda fuera del área visible del panel.

Se registran, entre otros, cursor de la partida, FEN, variante/práctica, hilo,
contexto, contenido de respuestas, disclosures, clase/estilo visual y posiciones
de scroll. Un cambio de contenido, jugada, scroll, resolución o zoom crea una vista
diferente. No se acumulan sus coordenadas como si la página fuera estática.

El observador invalida la vista inmediatamente. Tras al menos **120 ms de
estabilidad**, se registra una copia estática del DOM con estilos locales. Las
muestras de transición se conservan como inválidas, no se reasignan retrospectivamente
a una vista nueva. El scroll también se comprueba al recibir muestras para no
depender exclusivamente de la entrega de eventos del navegador.

Los paneles desplazados se reproducen con contenido recortado y posiciones
registradas, sin ejecutar JavaScript ni volver a cargar la partida en la aplicación.
El visor usa un iframe sandbox de solo visualización para la **interfaz realmente
registrada**, con el mapa encima. Así, una mirada sobre una respuesta antigua no
se pinta sobre una explicación distinta que apareció después. La vista histórica
se identifica en los controles y se escala uniformemente junto con su mapa cuando
el tamaño del navegador actual es diferente. El PNG conserva las dimensiones CSS
de la vista registrada, no las del navegador desde el que se revisa.

La representación **General por regiones** suma tiempo por región entre vistas
compatibles con los filtros. Pinta áreas regionales, **no posiciones de mirada
mezcladas de contenidos diferentes**. «Otro» se informa numéricamente, sin teñir
indiscriminadamente todo el viewport.

## Ponderación temporal y calidad

Para dos muestras consecutivas utilizables de la misma vista, tarea, ejecución
y segmento:

```text
Δtᵢ = tᵢ₊₁ − tᵢ
peso de la muestra i = Δtᵢ, si 0 < Δtᵢ ≤ 250 ms
```

No se salta sobre una fila inválida para unir puntos separados. No se prolonga
artificialmente la última muestra hasta el final de la sesión ni se rellenan
pausas/pérdidas de rostro. La integración se hace antes de agrupar espacialmente.
Dos series con distinta frecuencia y el mismo intervalo observado aportan el
mismo tiempo, no más intensidad por contener más puntos.

Se excluyen del mapa:

* Calibración y validación: la captura operativa todavía no está activa.
* Filas de otra sesión, incluso si aparecen dentro de un archivo mezclado.
* Predicciones no finitas, fuera del viewport o sin calibración numérica válida.
* Paneles del evaluador, transiciones, vistas inexistentes o sin contexto.
* Ventanas de 5 s/segmento con menos de 70 % de predicciones faciales válidas.
* Intervalos que cruzan pausa, tarea, ejecución o vista, o exceden 250 ms.

Un cambio del viewport/DPR/zoom respecto a la calibración invalida nuevas muestras
hasta recalibrar (o restaurar las condiciones calibradas). El aviso se muestra en
el estado del seguimiento. El zoom normal del navegador se registra y requiere
recalibración. Pinch/pan del viewport visual con escala distinta de 1 o desplazamientos
visuales no nulos se conserva como inválido: no se finge una proyección espacial
que el capturador actual no puede garantizar. Restaura ese zoom visual antes de
calibrar/continuar.

La escala azul → rojo representa densidad **temporal**, con radio de kernel de
40 píxeles CSS, muestreado en celdas de 4 px. La leyenda muestra el máximo en segundos
de la densidad acumulada para ese filtro. Cada filtro tiene su propia escala: no
compares colores entre mapas sin mirar los valores de la leyenda. En modo regiones,
la intensidad corresponde al tiempo total regional, no al kernel espacial.

El visor incluye error de calibración, muestras válidas/excluidas, duración de la
sesión y atención estimada por región. La duración incluye preparación/calibración;
la atención solo incluye intervalos de evaluación utilizables. Una calibración de
calidad baja se advierte sin presentar sus coordenadas como precisión garantizada.
Una calibración sin predicciones no genera datos «válidos» porque luego aparezca
una coordenada finita.

**No es detección de fijaciones, concentración mental ni tiempo de lectura exacto.**
El radio del kernel es un parámetro de representación, no un intervalo de confianza
del hardware ni una corrección del error de calibración.

## Persistencia, privacidad y exportación

* La sesión y los registros originales siguen respaldándose mediante la
  infraestructura existente. Ya no se trunca silenciosamente el registro ocular
  a 40 000 filas; si se alcanza la cuota se informa y los datos continúan en memoria.
* Los metadatos de vistas/CSS se guardan en `session.gaze_views`.
* El HTML estático se guarda aparte en IndexedDB,
  `iajedrez-evaluation-views` → `frames`, con clave `<sesión>:<vista>`.
  Se conserva una copia en memoria para mostrar/exportar incluso si falla el respaldo.
* No se guardan imágenes de webcam. El consentimiento ahora informa también de
  las copias de la interfaz y sus conversaciones. Se eliminan scripts, vídeo,
  canvas de cámara, listeners inline, controles del evaluador y recursos externos.
  Se ocultan contraseñas y elementos/campos marcados sensibles. Se eliminan áreas
  `hidden` y el contenido de disclosures cerrados de la copia visual.
* La copia DOM puede contener otros textos de la conversación, incluidos contenidos
  fuera del área recortada del panel. No es anonimización ni cifrado: utiliza
  identificadores anónimos y revisa el material antes de compartirlo.
* El PNG rasteriza la vista real guardada mediante SVG/foreignObject y combina la
  capa Canvas, con una leyenda al pie. Se congela vista/filtros/opacidad al iniciar
  la exportación, evitando carreras si cambian los controles mientras se genera.
* El CSV conserva **todos los registros originales de la sesión seleccionada**,
  incluidos los inválidos y sus motivos. No recorta silenciosamente el archivo
  según la tarea o vista que esté mostrando el visor. Contiene coordenadas originales
  y suavizadas, IDs, tiempos, contenedores, viewport, scroll y estado para auditar
  los filtros. «Válida» en la captura no sustituye los controles adicionales de
  calidad temporal aplicados por el analizador final.

Los JSON de sesión existentes contienen muestras y metadatos, pero **no incorporan
el HTML de IndexedDB**: una sesión importada en otro navegador puede no tener sus
vistas. Se informa y no se superpone sobre una interfaz ajena. Para compartir una
visualización autónoma, exporta sus PNG y el CSV. Las sesiones antiguas sin IDs de
vista/fase/sesión no se convierten en mapas espaciales retroactivamente.

## Verificación y límites pendientes

```bash
node --test tests/test_*.js
venv/bin/python tests/ui_gaze_heatmap.py
venv/bin/python tests/ui_usability.py
venv/bin/python tests/ui_eyetrack.py
venv/bin/python tests/ui_timeline.py
venv/bin/python -m pytest -q
```

La prueba nueva usa la página y API reales con predicciones de cámara simuladas.
Verifica ausencia de mapa durante tareas (incluida la antigua URL `heatmap=1`),
calibración excluida, scroll y coordenadas de contenido, estado del tablero,
invalidación por resize, datos sensibles ocultos, cierre efectivo, filtros,
PNG real con scroll, CSV, escalado del visor y recuperación desde IndexedDB tras
una navegación. Las pruebas matemáticas contrastan frecuencias de muestreo,
huecos, sesiones, tareas, vistas, calidad y ponderación temporal.

Se verificó la exportación PNG en Chrome. SVG/foreignObject, fuentes locales,
scrollbars y estilos complejos pueden presentar diferencias en otros navegadores;
si falla la rasterización, se muestra el error y el CSV sigue disponible. Vídeos,
contenido remoto y animaciones no se reproducen; los snapshots son estados
estáticos, no grabaciones de pantalla. La representación móvil del visor escala
el estado original, no reinterpreta coordenadas de escritorio sobre otro layout.

Pendiente: pruebas de precisión con webcam real, revisión en Firefox/Safari y
medición de sobrecarga con estudios largos. Los snapshots se agrupan tras cambios,
no se generan en cada muestra; aun así tienen coste y consumen almacenamiento.
Los intervalos descartados hacen que la atención sea una estimación conservadora,
no una reconstrucción de toda la sesión ni una prueba de comprensión del usuario.
