# Comprobación manual del autocompletado

1. Inicia la aplicación y abre `http://127.0.0.1:8765/?game=mauricio`; pulsa `/` y confirma que el campo recibe el foco.
2. Con el campo vacío y sin jugada seleccionada, comprueba que aparece una sugerencia tenue, pero no se envía.
3. Pulsa `Tab`: el texto se completa; verifica que el botón de envío no se activa por un envío automático y que no aparece una respuesta hasta pulsar «Enviar consulta».
4. Escribe «¿Cuál es el err», comprueba la continuación «or más grave de la partida?» y pulsa `Escape`: desaparece hasta que vuelvas a editar el campo.
5. Selecciona una jugada marcada con `??`, `?` o `?!`; comprueba que el chip de contexto muestra la jugada. Púlsalo para volver a «Chat general · cualquier jugada».
6. Prueba opciones de los pasos y seguimientos. Comprueba que una jugada contextualizada no muestra campos redundantes de aclaración y que «Siguiente error (…)» abre el error pendiente.
7. Repite en `http://127.0.0.1:8765/?game=mauricio&suggestions=0`; no deben aparecer ghost text, opciones ni seguimientos.

Los eventos de este estudio quedan en memoria y en `localStorage` bajo `iajedrez:ghostLog:<estudio>`; desde la consola se pueden exportar con `window.__ghostLog.export()`.
