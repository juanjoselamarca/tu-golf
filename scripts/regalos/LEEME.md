# Regalos de agradecimiento

Un aviso push con el botón «Ver tu regalo» que abre `/regalo/<clave>`: una imagen y un mensaje para esa persona.

## Agregar uno (≈5 minutos)

1. Agregar la entrada en `src/lib/regalos.json`, copiando la de `cristobal`. La clave es la ruta. Nunca va el
   apellido ni el correo: el repo es público.
   - `tarjeta.puntos`: máximo 4. En el texto, `**negrita**` y `\n` para cambiar de línea.
   - Íconos disponibles: los de `scripts/regalos/iconos.mjs`.
   - Los datos (número de usuario, rondas, ranking) se sacan con una consulta de lectura y se verifican antes.
2. `node scripts/regalos/crear-imagen.mjs <clave>` → `public/regalos/<clave>.webp`. Abrirla y revisarla.
3. PR → merge → Juanjo o Max promueven (la página y la imagen tienen que estar en producción).
4. Prueba con la cuenta propia:
   `node --env-file=.env.local scripts/regalos/enviar.mjs <clave> --a <tu correo> --enviar`
5. Si se ve bien, a la persona: el mismo comando con su correo.

Sin `--enviar`, el comando solo muestra qué mandaría y a cuántos dispositivos.
No mandar durante un evento en vivo (`node --env-file=.env.local scripts/ci/evento-en-vivo.mjs`).
