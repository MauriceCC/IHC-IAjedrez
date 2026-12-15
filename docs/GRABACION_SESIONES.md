# Grabación y reproducción de evaluaciones

## Activación

La grabación es **opcional**, independiente del consentimiento de cámara:

```text
http://127.0.0.1:8765/?game=entrevista&evaluation=1&eyetrack=1&record=1&pid=P01
```

También puedes elegir **Menú → Evaluación IHC → Resumen general → Solicitar
grabación de pestaña**. Si todavía no calibraste, queda solicitada para después
de calibrar. No es necesario activar Fitts ni KLM. Si solo quieres el mapa estático,
omite `record=1` y no solicites grabación.

1. Acepta el seguimiento ocular y completa la calibración habitual.
2. Lee el consentimiento propio de grabación y marca la aceptación explícita.
3. Pulsa **Autorizar y grabar pestaña**. En el selector del navegador selecciona
   **esta pestaña de IAjedrez**, no una pantalla ni una ventana.
4. Realiza la evaluación. El navegador muestra su indicador obligatorio de
   compartición, pero IAjedrez no dibuja mirada ni mapas sobre las tareas.
5. Pulsa **Finalizar evaluación**. Se detiene inmediatamente el codificador y la
   captura; una vez recibidos los últimos fragmentos se abre el reproductor.
   Sin vídeo, se conserva la apertura automática del mapa estático.

El navegador exige una acción de usuario y su propio selector: no se puede
autorizar ni seleccionar la pestaña silenciosamente. Se necesita HTTPS o localhost.

### Si no aparece la pestaña de IAjedrez

Usa **Chrome o Edge actualizado** y selecciona la sección **Pestaña de Chrome** /
**Pestaña de Microsoft Edge**, no «Ventana» ni «Pantalla». Si el selector que
prioriza la pestaña actual no la ofrece, cancélalo y pulsa **Elegir desde la lista
de pestañas**: este segundo botón abre el selector estándar sin `preferCurrentTab`.
Ambos mantienen `selfBrowserSurface:'include'` y requieren una acción de usuario.

Si el navegador o su integración de sistema solo ofrecen ventanas/pantallas,
la aplicación no puede añadir pestañas a ese selector: abre la evaluación en un
navegador compatible. No se acepta una pantalla entera como alternativa.
El error distingue una ventana/pantalla reportada de un tipo de fuente ausente.
Si falta `displaySurface` pero Capture Handle verifica **esta sesión y origen**,
se admite la captura: antes se rechazaba ese caso aunque estuviera verificado.
Sin ninguno de los dos mecanismos se rechaza por no poder confirmar una pestaña.

## Privacidad y fuente compartida

* `getDisplayMedia` se solicita con `audio:false`; MediaRecorder recibe **solo**
  la pista de vídeo autorizada. No se guarda audio de pestaña ni micrófono.
* No se conecta la webcam a MediaRecorder. Todos los elementos de previsualización
  de WebGazer se ocultan con CSS durante la captura, incluso al recalibrar.
* Se rechazan ventanas/pantallas reportadas por `displaySurface`. Si el tipo no
  se informa, se exige Capture Handle de esta sesión/origen para admitir la fuente.
* Cuando el navegador admite Capture Handle, se verifican el origen y el ID de
  esta sesión/pestaña. Se interrumpe si cambia ese identificador.
* Sin esa API, solo puede comprobarse que se comparte una pestaña y utilizar la
  confirmación explícita del participante de que es la actual. El reproductor
  advierte esa limitación; **no se afirma una verificación automática inexistente**.
* El vídeo conserva lo que se ve en IAjedrez, incluidas consultas, respuestas,
  diálogos y textos privados. **No está anonimizado ni cifrado**. A diferencia de
  los snapshots DOM del mapa estático, no puede enmascararse selectivamente un
  campo sensible ya grabado. Usa datos ficticios/anonimizados y revisa antes de compartir.
* Nada se sube al servidor. Los fragmentos WebM/MP4 quedan en memoria y en IndexedDB
  (`iajedrez-evaluation-views`, store `frames`, claves `<sesión>:recording-N`).
  Los metadatos quedan en el respaldo local de la sesión.
* Para retirar datos, utiliza la eliminación de datos del sitio del navegador;
  esto borra también otros estudios guardados en ese origen. No hay borrado remoto.

## Reproductor y exportación

### Ver puntos o números sin exportar

1. En **Evaluación → Participantes**, selecciona una sesión guardada.
2. En **Resultados**, pulsa **Ver vídeo con capas**. Recupera el original y la
   mirada del servidor; no empieza ninguna codificación, descarga ni subida.
3. Activa **Punto de mirada** para el punto móvil, o **Recorrido numerado
   (fijaciones estimadas)** para los números. Puedes desactivar el calor acumulado
   global para ver únicamente los puntos/números. Pulsa **Reproducir / Pausar**;
   también puedes desplazarte por la línea temporal.
4. Solo si necesitas un archivo, pulsa **Vídeo con mirada** (punto y trayectoria)
   o **Vídeo con recorrido numerado** (números). Estas exportaciones se descargan
   al navegador; no se guardan automáticamente como derivados en el servidor.
   **Generar vídeo con mapa de calor** de Resultados conserva su flujo independiente.
5. Al cerrar el reproductor vuelves a Resultados del participante seleccionado.

No hace falta generar un vídeo con calor para inspeccionar las capas, ni repetir
la sesión después de limpiar los fragmentos locales: se utilizan los datos del
servidor. Si faltan datos de mirada utilizables, sus exportaciones se deshabilitan;
el original continúa disponible. El botón con capas se deshabilita si falta el
vídeo original en el archivo.

El vídeo original es la base; cada capa tiene su propio interruptor:

* Punto ocular (predicción suavizada existente), trayectoria reciente de 1 s.
* Recorrido numerado de **fijaciones estimadas**, activable aparte del calor.
* **Calor acumulado global de toda la sesión**, activado por defecto: no se borra
  al cambiar módulo, tablero, consulta, vista o scroll dentro de la evaluación.
* Como alternativas independientes: calor dinámico de los últimos 2 s y calor
  acumulado de la **misma vista** (desactivados inicialmente).
* Cursor, ondas de clic y eventos temporales.

Hay reproducción/pausa, pasos de ±5 s, velocidad de 0,25× a 2×, línea temporal,
filtro por tarea y opacidad del calor. La lista de eventos permite saltar a sus
marcas. El filtro utiliza las ejecuciones de tareas registradas por el sistema
existente: no inventa tareas ni obliga a definirlas para grabar. Si una tarea no
coincide con vídeo grabado, se informa y no se reproduce contenido ajeno al filtro.

Exportaciones:

| Control | Resultado |
| --- | --- |
| Vídeo original | Blob de los fragmentos originales, sin recodificación ni overlays |
| Vídeo con mirada | Punto y trayectoria ocular sobre el vídeo, con el filtro temporal seleccionado |
| Vídeo con calor seleccionado | Exporta las capas de calor activadas: global de forma predeterminada; opcionalmente por vista y/o dinámico de 2 s. Respeta tarea y opacidad |
| Vídeo con recorrido numerado | Círculos por duración, números de orden y flechas entre agrupaciones compatibles |
| Mapa estático PNG… | Abre el visor estático existente para elegir vista y exportar PNG |
| Registros temporales CSV | Gaze original, cursor, interacciones y eventos con tiempo Unix ms y `media_ms` |

El formato se selecciona con `MediaRecorder.isTypeSupported`: WebM/VP8 o WebM,
y MP4 si es el formato admitido. **No se promete MP4 en todos los navegadores**.
El archivo mantiene extensión y MIME acordes al formato realmente generado.

El recorrido numerado usa agrupaciones de al menos 150 ms y dispersión de hasta
100 px CSS (rango X + rango Y), ponderadas por tiempo. No equivale a mediciones de
un eye tracker profesional. Los IDs siguen el orden global de la sesión; no se
conectan vistas, tareas o segmentos diferentes ni pérdidas de señal. La agrupación
en curso se calcula únicamente con los datos ya observados en ese instante.
El CSV temporal añade filas `estimated_fixation`, conservando las filas de mirada
original; el visor estático también permite exportarlas por vista/tarea.

Las exportaciones con capas usan Canvas `captureStream` + MediaRecorder y se
generan **en tiempo real**, a 1×, después de la evaluación. Se pueden cancelar.
Mantén la pestaña visible: las políticas de ahorro del navegador pueden reducir
fotogramas o retrasar la exportación en segundo plano. No se modifica el original.

Para sesiones guardadas en el servidor, el reproductor con capas y el generador
de calor usan directamente la misma URL de vídeo que **Ver vídeo original**,
con solicitudes nativas de medios y soporte HTTP Range. No descargan primero
el archivo completo mediante `fetch` para convertirlo en un Blob: esa ruta podía
fallar con «Failed to fetch» aunque el original se reprodujera normalmente.
Las sesiones que aún están solo en IndexedDB conservan la carga local con Blob.
La descarga del original archivado también es nativa y no requiere copiar el
archivo entero a memoria JavaScript. Cerrar el visor solo revoca las URL Blob
creadas localmente, nunca la dirección del archivo del servidor.

El CSV exporta toda la sesión, no solo el filtro del reproductor; las filas fuera
de intervalos grabados tienen `media_ms` vacío, sin asignarles vídeo ficticio.

Puedes reabrir el vídeo de la sesión finalizada desde **Resumen general → Reabrir
reproducción de sesión**. La API `SessionReplay.open(session)` también recupera
fragmentos locales de sesiones archivadas. El JSON de sesión **no contiene** el
vídeo; copiar solo ese JSON a otro navegador no traslada los fragmentos IndexedDB.

## Reloj, geometría y calidad

### Si no aparece calor después de compartir

Compartir una pestaña puede cambiar el área visible (por ejemplo, por la barra de
Chrome). Si ancho, alto, DPR o escala dejan de coincidir con la calibración,
las predicciones siguen siendo **inválidas** hasta recalibrar. Tras autorizar la
pestaña, el grabador espera al menos 600 ms sin cambios de viewport ni resolución
de la pista (límite de espera: 8 s). Si hace falta recalibrar, **todavía no inicia
MediaRecorder**: así no añade un prefijo con avisos o puntos de calibración.
Durante una grabación ya iniciada, redimensionar pausa el vídeo y ofrece
**Recalibrar y continuar**. Ctrl+Shift+K también conduce a esa recalibración.
No se graba la webcam
durante este proceso. Si se agotaron los tres intentos, inicia una sesión nueva.

Es posible elegir explícitamente continuar solo con vídeo, pero eso no convierte
la mirada inválida en válida. El reproductor muestra muestras válidas, muestras
sincronizadas dentro del filtro y segundos de atención utilizables. Desactiva las
exportaciones de mirada, calor o recorrido cuando faltan datos suficientes para
su respectiva capa; el vídeo original y el CSV permanecen disponibles.

Durante la exportación, la vista previa muestra el canvas que realmente se está
codificando, con su tiempo de exportación, no el fotograma pausado del reproductor.

Un CSV con todas las muestras `valid=false` **no permite recuperar un mapa fiable
retroactivamente**. No se reescalan coordenadas ni se cambia su validez para simular
calor: hay que realizar una nueva sesión con calibración válida en el viewport final.

La validación utiliza ahora un criterio orientativo más conservador: error medio
≤5 % de la diagonal y nunca más de 100 px. Superarlo ofrece recalibración o
continuación explícita con calidad baja; no se prometen mediciones precisas de
casillas o líneas ni siquiera por debajo del umbral. El estado muestra el error
numérico y las validaciones nuevas guardan media X/Y y sesgo firmado por punto,
sin corregir automáticamente ninguna coordenada. Al revisar datos antiguos, se
advierte del error alto aunque la etiqueta histórica dijera «alta»; no se modifica
esa etiqueta ni la validez original del registro.

El **acumulado global** es ahora el predeterminado del reproductor y del mapa final
PNG. Proyecta los intervalos válidos a un plano relativo 0–1000 por eje usando el
viewport propio de cada muestra/vista. Combina módulos y tamaños distintos **por
posición de pantalla**, no por casilla, pieza o texto. No modifica coordenadas
originales ni convierte pérdidas, transiciones o calibraciones en atención.
Las pausas no añaden tiempo ni borran lo anterior. Al retroceder en el vídeo se
recalcula únicamente el prefijo hasta ese instante, sin mostrar mirada futura.

El global utiliza una escala **logarítmica fija** de densidad temporal de 0–5 s
(rojo saturado desde 5 s), en lugar de renormalizar al máximo de cada fotograma.
Realza la visibilidad de miradas breves: antes dejaban solo una sombra azul casi
transparente aunque sus datos seguían acumulados. La opacidad crece de forma
monótona con la densidad, sin desvanecimiento por tiempo ni por cambio de módulo.
La misma transferencia visual se usa en reproducción, vídeo con calor y PNG global;
no cambia las muestras, los CSV ni los tiempos. Al retroceder se quita únicamente
la atención que todavía no ocurrió; los huecos no se rellenan ni se unen con trazos
artificiales. Los modos dinámico y por vista continúan separados. Mantiene el
kernel espacial sobre el plano relativo, por lo que no es una medición exacta de
tiempo de fijación ni una escala de precisión ocular.

El PNG global utiliza un fondo neutro y explica su interpretación. El vídeo
global lleva la indicación «pantalla relativa entre módulos» incorporada. El
botón de vídeo exporta las capas de calor seleccionadas y su configuración queda
congelada durante la exportación. «Toda la grabación» mantiene el acumulado total;
seleccionar expresamente una tarea recalcula su subconjunto, no modifica datos.
El mapa estático puede incluir mirada válida previa al comienzo del vídeo; el
reproductor/exportación solo suma intervalos que tienen vídeo sincronizado.

El acumulado **por vista** sigue disponible como alternativa: ese modo sí separa
contenido y scroll. Su historial permite saltar a vistas anteriores sin perder
sus registros, y no mezcla coordenadas de textos o tableros distintos.
Los clics y cambios de foco que no alteran contenido conservan la misma vista.
El pulso decorativo del contador de revisados se omite en las instantáneas y en
la comparación de clases; el contador, selecciones, textos, scroll y tablero sí
se conservan. No se modifica la animación visible ni se fusionan registros antiguos.
Vídeo y canvas mantienen el mismo rectángulo/aspecto, actualizado también si cambia
la resolución del vídeo durante la reproducción; no se compensa la barra de Chrome
con una resta arbitraria a la mirada.

Se reutiliza `IHCEvaluation.now()` (ancla Unix ms + `performance.now` monotónico),
el listener ocular existente y `EvaluationCapture`. Se añade un callback de cursor
al capturador compartido: **no se instala un segundo juego de listeners de ratón**.
La captura continúa con grabación activa aunque Fitts/KLM estén desactivados, sin
añadir sus mediciones a las colecciones de esos métodos si no están habilitados.
Las teclas se registran por categoría, no por texto escrito.

Los eventos `start`, `pause` y `resume` del MediaRecorder delimitan segmentos
activos. Cada uno relaciona tiempo de vídeo con tiempo de sesión. La recalibración
pausa el vídeo antes de mostrar los puntos y lo reanuda al terminar; ese hueco no
se convierte en tiempo operativo del vídeo. El reloj es aproximado: latencia del
evento del codificador más alrededor de un fotograma, con posible deriva del
codificador. No es sincronización de hardware ni precisión garantizada de milisegundos.
Se conserva esa incertidumbre en los metadatos y se advierte en pantalla.

Las coordenadas de WebGazer siguen siendo píxeles CSS de viewport. La proyección
es `x_video = x_css × ancho_video / ancho_viewport` (igual para Y), usando las
dimensiones reales de vídeo y el viewport asociado a cada registro/vista. No se
multiplica otra vez por DPR. Vídeo y canvas se escalan como una unidad en el visor.
Se presupone la captura completa de la pestaña, sin recorte/Region Capture externo.

La mirada solo se sostiene hasta 100 ms tras una muestra válida; no se interpola
entre predicciones. La trayectoria se corta ante pérdidas, huecos de más de 250 ms,
cambios de vista o segmento. El calor usa los intervalos dwell válidos del analizador
estático y los intersecta con los segmentos grabados. Las capas por vista no mezclan
píxeles de contenidos distintos; el global los combina solo como pantalla relativa.
Sin nuevos intervalos válidos, el global conserva lo acumulado, pero no añade calor
especulativo. La paleta azul→rojo es fija en el global y relativa al máximo del
instante en las capas por vista/dinámica. WebGazer sigue siendo una estimación
por webcam, no un instrumento clínico ni detector de fijaciones.

El navegador puede ignorar `cursor:'never'` y grabarlo dentro del vídeo. Se solicita
ocultarlo y se advierte cuando no puede confirmarse: la capa de cursor puede
desactivarse, pero los píxeles ya incorporados al original no se pueden eliminar.

## Fallos, rendimiento y comprobación

Rechazar permisos o elegir una ventana/pantalla no cancela la evaluación: se puede
reintentar o continuar sin grabación. Detener la compartición o un error del
codificador conserva el vídeo parcial, marca la interrupción y limpia la pista.
Al finalizar se reproduce lo recuperado con advertencia. Si falta un fragmento
archivado, se informa en vez de reconstruir silenciosamente un vídeo corrupto.

Un cierre forzado del navegador/proceso no garantiza el último fragmento, ni que
el contenedor incompleto sea decodificable. `pagehide` solicita detener/respaldar,
pero no puede garantizar la terminación de operaciones asíncronas al cerrar.
Descarga el original y los registros antes de abandonar una sesión importante.

La captura solicita 15 fps (máximo 30) y aproximadamente 2 Mbps. Los movimientos
se limitan a unos 30 registros/s, los fragmentos se emiten cada segundo y no se
calculan mapas durante la interacción. El coste del codificador depende del equipo;
no se ha validado una cota de sobrecarga en hardware de participantes. La copia de
fragmentos en memoria y el respaldo consumen espacio: 2 Mbps equivalen a unos
900 MB/h antes de variaciones del codificador. Si falla IndexedDB se advierte y
se mantiene la descarga desde memoria mientras la página siga abierta.

Archivos: `static/session-recorder.js`, `static/session-replay-core.js`,
`static/session-replay-ui.js` y `static/session-replay.css`.

```bash
node --test tests/test_*.js
venv/bin/python tests/ui_session_replay.py
venv/bin/python tests/ui_recording_viewport.py
venv/bin/python tests/ui_gaze_view_identity.py
venv/bin/python tests/ui_global_heatmap.py
venv/bin/python tests/ui_gaze_heatmap.py
venv/bin/python tests/ui_eyetrack.py
venv/bin/python tests/ui_usability.py
venv/bin/python tests/ui_timeline.py
```

La prueba de grabación usa **MediaRecorder y Canvas reales en Chrome**, sustituyendo
únicamente el selector de pantalla por una pista de Canvas. Cubre consentimiento,
permiso denegado, fuente incorrecta, identidad de pestaña, pausa/reanudación,
cursor/clics con KLM desactivado, reproductor, tres exportaciones WebM, cancelación,
CSV, recuperación tras navegación e interrupción. No sustituye la comprobación
manual del selector real, webcam y compatibilidad en cada navegador del estudio.
