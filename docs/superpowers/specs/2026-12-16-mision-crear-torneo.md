# Misión de una noche: crear un torneo en el mínimo de toques y con diseño PRO

**Pedido de Juanjo (15-dic-2026):** crear campeonatos con inscritos en la menor cantidad de clics posible y con el
diseño más pro posible, incluso más que el LB Open. Foco en que el proceso sea escalable y eficiente. Diseño lejos del
look IA, con fotos de canchas y golfistas. Las decisiones de diseño las toman los agentes. Corre de día el 16-dic-2026
(no alcanzó a partir esa noche) y cierra a las 22:00.

**Segunda noche (aprobada por Juanjo el 16-dic):** el 16-dic los cortes de cupo solo dejaron tiempo para el flujo y los
inscritos. El diseño y la verificación final corren el 17-dic solo en la ventana nocturna, de 00:00 a 07:30, con el
diseño primero (hasta las 06:00) y la verificación después. Juanjo lo corrigió el 16-dic: de día el PC y el cupo son
suyos. Esa noche usa lo que sobra del semanal, que se renueva a las 11:00 y se perdería. Los PRs de tipografía de Max
que bloqueaban el editor se cerraron el 16-dic.

## Qué es "terminado"

Un organizador de club que nunca usó la app crea desde el teléfono un torneo con 24 inscritos y grupos armados, sin
ayuda, y la pantalla se ve a la altura de un torneo de verdad. Se comprueba con un recorrido automático, no a ojo.

Metas (son metas, no mediciones: la primera tarea es medir el punto de partida):

| Escenario | Partida | Meta |
|---|---|---|
| A. Torneo individual stroke play, 24 jugadores pegados de una lista, grupos armados, listo para iniciar | medir | ≤ 12 toques |
| B. Evento de dos torneos (parejas y Ryder, como el LB Open) | ~70 toques (prueba a mano del 10-dic) | ≤ 30 toques |
| C. Repetir un torneo anterior con otra fecha y los mismos jugadores | medir | ≤ 6 toques |

Un toque = cada click o tap que exige el camino más corto. Enfocar un campo para escribir cuenta; teclear no. El conteo
vive en un solo helper de `e2e/helpers/` y en un spec permanente que falla si un escenario supera su techo, para que
nadie vuelva a inflar el flujo sin darse cuenta.

**Escalar:** 100 inscritos tienen que costar los mismos toques que 24. Todo lo que hoy se hace jugador por jugador
(tee, categoría, equipo, grupo, anotador) necesita un valor por defecto correcto y una acción para todos a la vez.

## Cómo se bajan los toques (en este orden)

1. **Deducir** en vez de preguntar: del torneo anterior, de la cancha, de la lista pegada, del perfil.
2. **Dejar por defecto** lo que casi todos eligen, visible y editable en el resumen.
3. **Juntar** decisiones en una pantalla; nunca una pantalla para una sola pregunta obvia.
4. **Plegar** lo opcional al final.

Nunca bajar toques escondiendo un error: si la app dedujo algo dudoso (un tee, un índice), lo muestra y se corrige en un toque.

## Lo que ya se sabe (prueba a mano del 10-dic; verifica que siga pasando antes de arreglar)

Bugs:
- «Varios» (pegar lista) deja a todos SIN tee aunque la pantalla dice que usa el tee por defecto: ~10 toques extra.
- El selector muestra «Rojo» dos veces, sin decir Damas o Varones.
- Copys: «de ese pareja» → «de esa pareja»; «2 equipos completos» → «2 parejas completas».
- #775: un índice plus se ve «-2» en HCP mín/máx.

Toques que sobran:
- Paso «+ Empezar desde cero» después de «Crear el torneo 1»; el nombre no llega enfocado.
- Falta la tarjeta directa «Copa por equipos (Ryder)» y ofrecer «Evento de dos torneos» en «¿Cómo quieres jugar?».
- El Equipo 1 parte llamándose «General». Falta la opción «Hoyos 10-18».
- Organizador como anotador cuando nadie tiene cuenta. Copiar jugadores entre los torneos del mismo evento.
- La caja de portada ocupa demasiado. Categorías aparece antes que Rondas. Capitanes y multiplicador ×N solo están fuera del wizard.

Del consejo del 24-nov (`docs/design-decisions/2026-11-24-consejo-pantallas-ronda-torneo-inscripcion.md`): una sola
fecha, cancha antes que categorías, lo opcional plegado al final, tocables ≥ 44 px, de 5,7 a 3 pantallas de alto.

Se mantiene porque funcionó: «Misma cancha y fecha que el primero», pegar lista, armar los matches por índice, nombre
de pareja automático y la hoja de revisión antes de iniciar.

## Decisiones ya tomadas por Juanjo (no se reabren)

- **Modo (Gross/Neto) es obligatorio y parte sin elegir.** Es un toque que se paga a propósito.
- El asistente IA es Pro y no está habilitado: no ocupa el primer pantallazo ni muestra «Cargando asistente…».
- Evento = casa única, con un solo botón que va de Preparar a Iniciar. Portada: variante B (`docs/design-decisions/2026-12-10-portada-evento-b.md`).
- Nombre de club = el oficial de FedeGolf, nunca recortado. HCP visible a 18 hoyos. La jerga de golf no se traduce.
- Español de Chile, sin voseo: «ingresa», «elige». Textos cortos. Sin emojis: íconos SVG de línea fina.
- **Quitarle al organizador algo que hoy puede hacer es decisión de Juanjo.** Se pliega o se mueve; no se elimina.
- No se manda nada a «agregar después» si el panel no lo puede editar (hoy `EditTorneoForm` no edita premios, administradores ni categorías).

## Diseño

- Constitución: `DESIGN.md` completo (§4 escala tipográfica, §7 layout, §10b imágenes, §13 anti look IA, Jurisprudencia). Marca: logo, navy y dorado.
- La referencia es una transmisión de torneo o el programa impreso de un club serio, no una plantilla SaaS. Prohibido:
  gradientes de plantilla, tarjetas idénticas en grilla, íconos en circulitos, texto centrado por defecto, brillos.
- **Fotos:** reales, de canchas y de golfistas. Solo Pexels o Unsplash, verificando la licencia en la página de cada
  foto. Golfistas de espaldas, lejos o en silueta: sin caras reconocibles ni marcas visibles. Nunca fotos oficiales de
  Augusta ni del PGA Tour, ni imágenes generadas. WebP, 1600 px de ancho máximo, y con su fila en la tabla de créditos de
  `public/eventos/galeria/` y en `src/lib/eventos/galeria-de-portada.ts`. Ábrelas y míralas antes de usarlas.
- La foto da contexto y no estorba: texto legible al sol (contraste AA medido sobre la foto real) y formulario a la vista sin scroll.
- 390 px primero, claro y oscuro, y después escritorio. Maquetas solo con datos que existen en la app.

## Límites

- Nada de datos de prueba en producción. Todo se prueba en la app local contra la base de pruebas
  (`docs/claude/base-de-pruebas.md`): `node --env-file=.env.local scripts/test-db/e2e-local.mjs -- <spec> --project=mobile-chromium-auth`.
- Lo de `.github/critical-zone-paths.txt` no se mergea de noche: incluye `src/golf/torneo/`, `src/components/torneo/`,
  `src/app/torneo/[slug]/` y migraciones. Importa de ahí sin modificar. Si un ahorro lo exige de verdad, descríbelo en la
  bitácora (archivo, cambio, toques que ahorra) para hacerlo de día; no lo mezcles en tu PR.
- Si cambias un botón o un texto que usan los specs, actualiza en el mismo PR `e2e/helpers/simulacion-lb`,
  `e2e/helpers/organizador-editor.ts` y los specs afectados.
- Memoria del PC justa (~1,6 GB libres): un build o navegador a la vez y ciérralo al terminar.
- Orden del código: «el que toca, ordena» y «un concepto, una fuente» (`CLAUDE.md`).
