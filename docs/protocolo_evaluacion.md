# Protocolo de usabilidad de IAjedrez — N participantes

## Flujo actual: panel único y acciones automáticas

1. Iniciar el servidor desde la raíz:

   ```bash
   IAJEDREZ_EVALUATION=1 venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
   ```

2. Abrir `http://127.0.0.1:8765/?game=entrevista&evaluation=1&protocol=1`.
   La única entrada del menú es **Evaluación**. Sus pestañas son Participantes,
   Sesión y Resultados; Avanzado permanece cerrado por defecto. KLM, Fitts,
   depuración y el protocolo observado anterior siguen disponibles allí.
3. Pulsar **Nuevo participante**, indicar edad y Elo si se conocen y comenzar.
   El PID libre se propone desde el servidor sin límite de cantidad. Se reserva
   inmediatamente en disco, aunque todavía no haya terminado tareas: en la lista
   aparecerá como incompleto. No introducir nombres reales.
4. Aceptar o rechazar por separado los consentimientos existentes. Si se acepta
   cámara, calibrar y validar; si se acepta vídeo, compartir esta pestaña. No se
   reutiliza la calibración de la persona anterior. Una calidad baja no garantiza
   precisión por casilla. Sin consentimiento/datos no se inventan mapas ni vídeos.
5. En Sesión leer el enunciado y pulsar **Iniciar tarea N** (`Ctrl+Alt+S`). El
   panel muestra únicamente tareas, enunciado, reloj y controles de iniciar/abandonar.
   No abrir Avanzado durante la medición. Se puede cerrar el panel y usar atajos.

| Tarea | Condición de fin en el flujo automático |
|---|---|
| T1 | Bando elegido y primer ?? propio abierto. |
| T2 | El moderador pulsa **Terminar tarea 2** (`Ctrl+Alt+E`) tras escuchar la respuesta verbal. |
| T3 | Consulta sobre el error y respuesta visible con el mismo ID de solicitud. |
| T4 | «Ver la alternativa» / «Comparar con el motor», consulta y respuesta visible; o variante alternativa abierta. |
| T5 | Otro error pendiente queda abierto (no basta pulsar el chip). |

**Lograda = completó la acción en la interfaz. No acredita comprensión.** La
comprensión debe estudiarse por separado; no presentar estos ✓ como aciertos
conceptuales. Los enunciados completos siguen en las configuraciones de las tareas.

- Si se bloquea: **Abandonar tarea** (`Ctrl+Alt+A`). No hay tiempo límite por
  defecto; se puede fijar uno en Avanzado antes de empezar (segundos de tiempo
  activo, sin pausas). La recalibración pausa automáticamente el cronómetro.
- Tras T5 el guardado se ejecuta solo. Para detener la sesión completa antes,
  usar **Avanzado → Abandonar sesión**: las tareas no realizadas se marcan abandonadas.
- Esperar **Guardado ✓**. Si aparece error, pulsar **Reintentar**, sin recargar:
  se conserva el material local para completar la subida. La limpieza automática
  de vídeo e instantáneas ocurre únicamente tras respaldo completo verificado.
- Volver a Participantes → Nuevo participante, **sin recargar**. Se reinician
  conversación, revisados, bando, selección, reloj y capturas con un UUID distinto.
  El listado persistente se consulta en el servidor, no en localStorage.
- Pulsar un PID para consultar Resultados: tiempos y ✓/✗, visor/PNG de cada mapa
  y evolución temporal. Pulsar ✓/✗ corrige el resultado; se conserva una revisión
  adicional en `.resultados/`, sin modificar JSON/CSV originales. El resumen aplica
  esas correcciones; los PNG/informe históricos conservan la etiqueta original.
- **Generar vídeo con mapa de calor** recupera el original del servidor, no de
  IndexedDB. Se genera después de las tareas, bajo demanda y con pestaña visible.
  No es necesario codificarlo para guardar la sesión original. Si faltan datos
  utilizables se informa la limitación en lugar de fabricar calor.
- **Exportar resumen (CSV)** genera `resumen_por_tarea.csv` con todos los participantes.
  El script al final de este documento conserva filtros y estadísticas ampliadas.

### Privacidad del panel y almacenamiento

`data-evaluation-ui` excluye los controles de mirada, mapas e instantáneas. Esa
marca por sí sola no basta para ocultar una captura de pestaña: en el flujo nuevo,
el vídeo original se codifica desde un Canvas que sustituye el rectángulo de esos
controles por fondo neutro, antes de MediaRecorder. No se graban sus enunciados,
cronómetro ni tabla. No se reconstruye contenido tapado por el panel. Cerrar el
panel mientras el participante actúa evita tapar parte de la interfaz.

Los archivos siguen en `data/evaluaciones/<pid>/`; sesiones repetidas en
`<pid>/sesiones/<session_id>/`. Se añade un registro de reserva `.registro.json`.
Nada se borra del servidor automáticamente. Tras respaldo completo se liberan
solo las instantáneas y fragmentos de la sesión actual del navegador; el historial
de las otras personas no se toca. La limpieza manual de un participante entero
sigue en Avanzado y requiere confirmación.

El modo automático se prueba con `venv/bin/python tests/ui_evaluation_hub.py`:
tres personas sin recargar, contexto nuevo sin almacenamiento local, correcciones,
gráficos, resumen, generación de calor desde servidor y enmascarado del vídeo.
Los permisos reales, la barra de captura y la precisión de webcam requieren piloto
manual. Los datos del servidor permanecen sin anonimizar ni cifrar: proteger el
equipo y acordar conservación/eliminación con cada persona.

## Referencia avanzada: protocolo observado anterior

Lo que sigue describe el flujo **manual/observado**, conservado en Avanzado. Sus
atajos de calificación y guardado no son necesarios en el flujo automático. Para
abrir directamente su formulario se puede usar `protocol=manual` en lugar de `protocol=1`.

## Preparación

1. Instalar dependencias con `venv/bin/python -m pip install -r requirements-dev.txt`.
   Para consultas nuevas y variantes, disponer de Stockfish en PATH o configurar
   `STOCKFISH_PATH`. Usar Chrome/Edge actualizado; no cambiar zoom o viewport durante
   el ensayo. Las pruebas automatizadas no sustituyen la validación con cámara real.
2. Iniciar desde la raíz del proyecto:

   ```bash
   IAJEDREZ_EVALUATION=1 venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8765
   ```

3. Abrir siempre el mismo `game` para el estudio. Ejemplo del flujo manual:
   `http://127.0.0.1:8765/?game=entrevista&evaluation=1&protocol=manual&eyetrack=1&record=1`.
   No activar Fitts/KLM salvo que se estudien por separado: el protocolo tiene su
   propio cronómetro. Sin cámara/vídeo, omitir `eyetrack=1&record=1`.
4. Registrar PID, edad, Elo aproximado (vacío si no sabe), experiencia breve y bando.
   El PID sugerido es el primer Pnn libre en el disco (P01…P99, P100…); se admite
   cualquier identificador de 1–16 letras ASCII, números, `_` o `-`. No usar nombres
   reales. La estimación de almacenamiento es orientativa; atender el aviso de poco
   espacio. El bando del formulario es el esperado, **no** confirma la elección del
   participante dentro de la interfaz.
5. Explicar y aceptar por separado los consentimientos existentes de cámara y de
   grabación. La cámara se procesa localmente y no se graba; el vídeo de pestaña
   conserva todo texto visible, sin anonimizar, pero sin audio. No mostrar datos
   personales ni otras aplicaciones. Acordar custodia y plazo de conservación.
6. Calibrar: nueve puntos, esperar «Listo», cinco clics espaciados por punto.
   Validar mirando cinco puntos sin hacer clic. Calidad orientativa aceptable:
   error ≤ `min(5 % de la diagonal, 100 px)`. Si es baja, recalibrar o registrar la
   limitación; no prometer precisión por casilla ni interpretar muestras inválidas.
7. Compartir **esta pestaña**, no ventana ni pantalla. Esperar el estado de grabación
   y una calibración válida antes de iniciar. Verificar manualmente la barra de
   captura y que no tape la interfaz; recalibrar tras cambios de tamaño. Denegar
   grabación no impide evaluar tiempos/resultados, pero no generará vídeos.

## Guion de bienvenida

«Evaluamos la interfaz, no tu habilidad. Usarás la misma partida en cinco tareas.
Puedes expresar tus dudas. Intenta resolver cada tarea por tu cuenta; si necesitas
ayuda la registraré. Puedes detenerte o retirar tu participación. Al explicar una
jugada, usa tus propias palabras.»

No revelar las respuestas esperadas. Prepararlas antes del ensayo desde el informe
de la partida; cada intento las conserva en `sesion.json`/`tareas.csv`. Las señales
automáticas documentan acciones, **no** certifican comprensión ni califican éxito.

## Tareas y criterios

Leer el enunciado antes de iniciar el cronómetro. `Ctrl+Alt+S` inicia la seleccionada.
Al observar el final, detener con `Ctrl+Alt+E` y calificar; también se puede calificar
directamente para detener y asignar resultado en un solo atajo. Al calificar queda
seleccionada la siguiente tarea. La explicación verbal forma parte de la tarea.

| Tarea | Enunciado literal | Criterio observado |
|---|---|---|
| 1. Resumen | «Indica con qué color jugaste y abre el primer error grave de la partida.» | Elige su bando y abre el primer `??` de ese bando, no uno del rival. |
| 2. Tablero | «Mirando el tablero, dime qué jugada hiciste y cuál era la alternativa.» | Identifica correctamente la jugada real y la alternativa del error abierto. Confirmación verbal del moderador. |
| 3. Por qué | «Pregunta a la IA por qué esa jugada fue un error y explícame con tus palabras qué pasó.» | Envía consulta sobre el error, ve la respuesta y explica correctamente la consecuencia. No basta leerla. |
| 4. Comparar | «Mira la jugada alternativa y explícame qué logra que tu jugada no lograba.» | Abre la variante alternativa y explica la diferencia. «Ver la alternativa» y «Comparar con el motor» envían consultas: después debe abrir la línea. |
| 5. Siguiente | «Pasa al siguiente error de la partida.» | Abre otro error pendiente del bando evaluado, según la respuesta esperada guardada al iniciar el intento. |

Las tareas 2–4 trabajan sobre el error abierto, conservando el contexto. Si una tarea
previa falló, preparar ese contexto **antes** de iniciar la siguiente y anotarlo como
intervención del moderador. No cambiar de partida. Para repetir una tarea, calificar
el intento anterior, seleccionarla otra vez e iniciar: se crea otro `run_id`.

## Atajos del moderador (Ctrl+Alt más la tecla)

| Tecla | Acción |
|---|---|
| `U` | Abrir registro de participante (también Menú → Protocolo de usabilidad). |
| `1`…`5` | Seleccionar tarea, sin iniciar; exige cerrar/calificar el intento anterior. |
| `S` | Iniciar intento. |
| `E` | Detener; queda pendiente de calificación. |
| `L` | Lograda sin ayuda. |
| `H` | Lograda con ayuda. |
| `N` | No lograda. |
| `A` | Abandonada. |
| `Y` | Registrar una ayuda durante el intento (contador). |
| `P` | Pausar/reanudar manualmente. |
| `M` | Nota opcional del intento actual/último (el diálogo pausa el cronómetro). |
| `F` | Finalizar sesión; un intento activo sin calificar se cierra como abandonado. |
| `G` | Guardar sesión y vídeos disponibles en el servidor. |

`Ctrl+Shift+K` conserva su función de recalibrar. Los avisos son breves y no alteran
el layout. Abrir el panel del evaluador y recalibrar pausan automáticamente la tarea;
no usarlos para guiar inadvertidamente al participante. Reanudar una pausa manual
no cancela otras pausas activas. El cronómetro mide acciones y explicaciones, no
los atajos del moderador. Usar `M` antes de `F`: tras finalizar no se editan resultados.

## Bloqueo, ayuda y resultados

- Dejar que intente resolverlo. Fijar antes del estudio un mismo tiempo/límite de
  intervención para todos; no cambiarlo según el participante.
- Si se presta una pista, registrar cada intervención con `Y` y describirla con `M`.
  La ayuda durante la tarea forma parte de su tiempo; `P` es para interrupciones
  externas (problema técnico, descanso), no para ocultar dificultad.
- `lograda`: cumple el criterio sin ayuda. `lograda_con_ayuda`: lo cumple después
  de ayuda (registrar contador). `no_lograda`: no cumple el criterio al detenerse.
  `abandonada`: no termina o decide desistir. La aplicación no infiere el resultado
  del contador de ayudas: el moderador debe elegirlo coherentemente.
- Un envío sin respuesta visible no cuenta como comprensión. Documentar errores
  de sistema; el tiempo neto descuenta esperas hasta respuesta visible/fallo o fin
  de intento, sin descontar dos veces intervalos solapados con pausas.

## Cierre de cada sesión y siguiente participante

1. Calificar los cinco intentos y añadir notas; esperar cualquier respuesta pendiente.
   Pulsar `Ctrl+Alt+F` para detener captura y cerrar métricas.
2. Pulsar `Ctrl+Alt+G` (o Menú → Guardar sesión en el servidor). Se sube el vídeo
   original y se reutiliza el exportador de calor **después** de las tareas. Mantener
   la pestaña visible; la codificación puede durar aproximadamente lo que el vídeo.
   «Guardar vídeo con mapa de calor» del menú ejecuta el mismo guardado completo.
3. Esperar «Guardado completo». Cancelar el exportador deja respaldo parcial: no
   limpiar ni recargar. Reintentar en la misma página; los archivos idénticos se
   aceptan y los diferentes se rechazan, nunca se sobrescriben. Ante error de servidor
   se descargan JSON/CSV y el original disponible: permitir descargas múltiples.
   Ese respaldo **no equivale** a un archivo completo confirmado en el servidor.
4. Verificar `data/evaluaciones/<pid>/`: `sesion.json`, `tareas.csv`, `eventos.csv`,
   `mirada.csv`, `aoi.csv`, `heatmap_tarea1.png`…`heatmap_tarea5.png`,
   `evolucion_tarea1.png`…`evolucion_tarea5.png`, `informe.html` y, cuando disponibles,
   `video_pantalla.webm|mp4`, `video_heatmap.webm|mp4`. Abrir `informe.html` localmente.
   Son 18 archivos públicos con ambos vídeos. No se fabrican vídeos ni mirada si
   faltan consentimiento/datos sincronizados; el manifiesto informa esa ausencia.
5. Opcional: Menú → Limpiar datos locales de este participante. Exige respaldo
   completo de **todas** sus sesiones conocidas, incluidos fragmentos originales,
   y confirmación explícita. Borra sus datos de este navegador e IndexedDB; no
   toca otros participantes ni el servidor. No se limpia automáticamente.
6. Recargar la URL para la siguiente persona, nunca reutilizar la página finalizada.
   Se propone el siguiente PID libre y se limpian conversación, revisados y bando
   de la nueva sesión sin pisar los de otras sesiones.
7. Para repetir un participante, escribir su PID y confirmar «otra sesión». Genera
   otro UUID y guarda en `<pid>/sesiones/<session_id>/`. No modifica la primera.
   Una vez limpiados los datos locales no se pueden reexportar desde esa página;
   los archivos del servidor permanecen disponibles en disco.

## Cierre del estudio (cualquier N)

```bash
venv/bin/python scripts/resumen_evaluacion.py
venv/bin/python scripts/resumen_evaluacion.py --excluir P03 P07
venv/bin/python scripts/resumen_evaluacion.py --solo-calibracion-ok --tarea 3
```

Se regeneran `resumen_usuarios.csv` (filas por tarea/intento con metadatos),
`resumen_por_tarea.csv` y `resumen_aoi.csv`. El primero conserva los intentos y las
sesiones repetidas; los tiempos agregados y sus IC95 bootstrap usan medias por
participante para no inflar N con intentos correlacionados. Se informa número de
personas e intentos, mediana/IQR y atípicos marcados (no eliminados); con N < 5 el
intervalo se marca poco fiable. Las tasas de resultado son por intento.
Los agregados AOI omiten calibración baja/desconocida; `--solo-calibracion-ok`
filtra también los demás agregados. Las carpetas incompletas se anuncian en consola.
Guardar junto al estudio las decisiones de exclusión y los comandos usados.

No hay ventana de moderador BroadcastChannel ni mapa agregado multiusuario (opcionales
omitidos). Los mapas individuales por tarea muestran solo la vista dominante y
declaran si había varias; el global mantiene fondo neutro y coordenadas relativas.
Todo el almacenamiento es local: proteger navegador y disco, conservar un respaldo
según consentimiento y detener el servidor con `Ctrl+C` al terminar.

## Verificación técnica reproducible

```bash
venv/bin/python tests/run_evaluation_regressions.py
venv/bin/python tests/ui_protocol_complete.py
```

El segundo prueba cinco tareas, PNG, dos vídeos MediaRecorder reales, reintento y
limpieza con cámara/captura simuladas. Antes de reclutar, realizar además un piloto
manual para comprobar permisos reales, selección de pestaña, visibilidad de la barra
de captura, calidad de webcam, disponibilidad de Stockfish y espacio en disco.
