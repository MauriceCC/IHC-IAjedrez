# Evaluación oculta del lienzo (un equipo)

Abre `/lienzo?evaluation=1`. Sin ese parámetro no se cargan las herramientas de
evaluación. No hay botones de evaluación ni atajos del moderador en la ayuda del
participante, salvo **Mayús+Supr** (reiniciar el lienzo), que sí figura en «Atajos». Los atajos no son una barrera de seguridad: quien los conozca puede
abrir el panel en ese equipo.

## Preparación

1. Antes de entregar el equipo, pulsa **Ctrl+Alt+U** para abrir el panel.
2. Registra un código de participante. Se vacía el lienzo, no las evaluaciones
   anteriores. Las cinco tareas propuestas se muestran en el panel; comunícalas
   verbalmente. Están adaptadas al lienzo, no al análisis de tres columnas.
3. Activa la mirada si el participante acepta. El consentimiento, los permisos de
   cámara y la calibración **sí son visibles**: no se registra la cámara sin ellos.
4. Si quieres vídeo, pulsa **Autorizar grabación de la interfaz**. Acepta el
   consentimiento y comparte únicamente esta pestaña de IAjedrez en Chrome/Edge.
   No se captura audio ni vídeo de la cámara. Puedes grabar la interfaz sin mirada;
   para obtener puntos/calor necesitas activar y calibrar la mirada por separado.
   La cámara se calibra primero; si compartir cambia el tamaño, se solicita
   recalibrar antes de comenzar. También se puede rechazar el vídeo.
5. Cierra el panel y entrega el equipo. **Ctrl+Alt+S** inicia la tarea seleccionada.
   No puede iniciarse mientras quede pendiente el permiso de grabación.

## Atajos (todos con Ctrl+Alt)

| Tecla | Acción |
| --- | --- |
| U | Abrir/cerrar el panel del moderador; mientras está abierto se pausa la tarea |
| 1–5 | Seleccionar tarea, sin iniciar; requiere no tener intento pendiente |
| S | Iniciar tarea y cerrar panel |
| E | Detener el cronómetro, sin asignar resultado |
| L | Calificar el intento detenido como logrado |
| H | Logrado con ayuda |
| N | No logrado |
| A | Abandonado |
| Y | Registrar una ayuda durante la tarea |
| P | Pausar/reanudar manualmente |

**Mayús+Supr** reinicia el lienzo, también sin `?evaluation=1`. Pide confirmación y después
ofrece **Deshacer** durante 12 segundos; no borra las evaluaciones guardadas ni detiene una
tarea en curso. Ctrl+Alt+R también vale, salvo que otro programa la reserve (NVIDIA
Overlay lo hace). El reinicio y el «Deshacer» quedan registrados en la sesión.

**Visualización** (◐): el tema sigue al sistema operativo. Antes de cada sesión elige
«Claro» u «Oscuro» para que todos los participantes vean lo mismo; los cambios quedan
registrados como `visualizacion_cambiada` (y «Ordenar», como `lienzo_ordenado`) y los mapas conservan el aspecto visto.

Primero **E**, después la calificación. El tiempo que tardes en calificar no se
suma a la tarea. No hay notificaciones, cronómetros ni puntos visibles durante
la prueba. Si un atajo no es válido, el error se conserva para verlo al abrir
el panel. Comprueba previamente que el sistema operativo no reserve estas teclas.

## Resultados

Detén y califica el último intento; abre el panel y pulsa **Finalizar sesión**.
Espera a que se guarden los últimos fragmentos. Si se autorizó la grabación,
**Vídeo de esta sesión** ofrece **Vídeo original**, **Punto de mirada**,
**Vídeo con calor** y **Mirada + calor**. El reproductor permite cambiar de modo,
combinar capas, filtrar por tarea y descargar el original o versiones con capas.
Los controles del moderador se cubren con fondo neutro antes de codificar el
vídeo; no se reconstruye el contenido tapado. Los permisos y la indicación de
compartición del navegador no se pueden ocultar desde la aplicación.

Desde la lista de participantes puedes revisar el mapa de calor y el recorrido
numerado de fijaciones estimadas, por tarea y por vista. Las vistas registran las
transformaciones y el desplazamiento del lienzo: las muestras durante movimientos
se invalidan hasta tener una vista estable. El modo global acumula posiciones de
pantalla, no posiciones sobre un mismo nodo; usa el modo por vista para interpretar
contenido específico.

Al finalizar también aparece **Ver mapa / recorrido de puntos de esta sesión**,
que utiliza la sesión en memoria aunque no se haya podido recuperar una copia
del almacenamiento. El panel muestra los errores de guardado/lectura por separado:
si aparecen, exporta el JSON antes de recargar, cerrar o cambiar de participante.

El panel de evaluación y la calibración no cuentan como atención a la interfaz.
La calibración de la cámara no garantiza precisión a nivel de casilla o texto.
Los cambios de tamaño/zoom del navegador requieren recalibrar (Ctrl+Shift+K);
consulta su estado en el panel. El zoom interno del lienzo registra otra vista,
sin cambiar la calibración de pantalla.

Los participantes y resultados se guardan **en este navegador** (localStorage e
IndexedDB), sin subida automática al servidor. El vídeo de pantalla solo se graba
si se autoriza explícitamente; las sesiones anteriores sin vídeo no pueden
convertirse retrospectivamente en grabaciones.
Usa **Exportar sesión JSON** antes de cerrar o cambiar de equipo: incluye eventos,
resultados, mirada e instantáneas de las vistas, pero **no el archivo de vídeo**.
Descarga también **Vídeo original** desde el reproductor. El visor actual consulta las vistas
locales; no se ha añadido un importador del JSON. Si la cuota se agota, el panel
avisa; no borres datos del navegador antes de exportar. Cerrar o recargar durante
una tarea interrumpe la sesión: no hay reanudación automática de intentos.
