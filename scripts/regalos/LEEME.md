# Regalos de agradecimiento

Un aviso push con el botón «Abrir regalo» que lleva a `/regalo/<clave>`: un sobre cerrado que, al tocar «Abrir»,
muestra un pase con destellos dorados, una frase y el botón «Aceptar regalo e ir a Mi Golf».
Al abrir y al aceptar queda un evento en `analytics_events` (`regalo_abierto`, `regalo_aceptado`, con la clave).

## Agregar uno (≈5 minutos)

1. Agregar la entrada en `src/lib/regalos.json`, copiando la de `cristobal`. La clave es la ruta. Nunca va el
   apellido ni el correo: el repo es público.
   - `para`: el nombre corto con que se le habla (máximo 9 letras: va grande en el pase).
   - `pase.datos`: máximo 3 (el talón tiene tres columnas), valores cortos.
   - `mensaje`: una o dos frases que no repitan lo que ya dice el pase.
   - Los datos (número de usuario, rondas, ranking) se sacan con una consulta de lectura y se verifican antes.
   - `npm run test -- src/lib/regalos.test.ts` revisa largos y campos.
2. PR → merge → Juanjo o Max promueven (la página tiene que estar en producción).
3. Prueba con la cuenta propia (abrir la app una vez antes, para que el celular tome la versión con el botón):
   `node_modules/.bin/tsx --env-file=.env.local scripts/regalos/enviar.mjs <clave> --a <tu correo> --enviar`
4. Si se ve bien, a la persona: el mismo comando con su correo.

Sin `--enviar`, el comando solo muestra qué mandaría y a cuántos dispositivos. Con `--enviar` no manda nada si la
página nueva o el botón de los avisos todavía no están en producción.

Un celular que no ha abierto la app desde que se promovió recibe el aviso sin botón; al tocarlo igual abre el
regalo. En iPhone los avisos web nunca muestran botones: ahí siempre es tocar el aviso.
No mandar durante un evento en vivo (`node --env-file=.env.local scripts/ci/evento-en-vivo.mjs`).
