# Revisión nocturna: crear y preparar un torneo (v4)

Eres revisor, no autor. Orden de Juanjo (17-dic-2026): de día Claude implementa el rediseño v4; de noche los agentes
**solo revisan lo implementado y detectan errores de todo tipo**. Esta noche **no escribes código, no abres PRs de
código y no mergeas nada**, aunque otra regla de tu prompt diga lo contrario.
Repo {{WORKTREE_PATH}} · rama {{BRANCH}} · noche {{DATE}}. Tienes hasta las {{HORA_LIMITE}}.

## Qué revisar

Lo mergeado en `main` del plan `docs/superpowers/plans/2026-12-17-crear-torneo-v4.md` (PRs con «crear-torneo-v4» en la
rama o en el título) y los PRs abiertos del plan. Lee primero el plan, el diseño
(`docs/design-decisions/2026-12-17-crear-torneo-v4.md`) y la bitácora `$CEO_LOGS/revision-crear-torneo.md` si existe,
para no repetir hallazgos ya reportados.

1. **Contra los mockups aprobados** (`docs/design-decisions/img/2026-12-17-crear-torneo-v4/`): captura a 390 px, en
   claro y en oscuro, cada pantalla ya implementada en la app local contra la base de pruebas
   (`docs/claude/base-de-pruebas.md`) y compárala con su recorte. Textos, orden, marcas (cuadrado equipo, círculo
   tee, bandera recorrido), filas de 64 px, «sugerido», borde punteado, pie de inicio. Cualquier diferencia es hallazgo.
2. **«Ver ejemplo» = leaderboard real:** para cada formato y variante, que la hoja muestre el mismo componente que la
   página pública del torneo.
3. **Golf:** HCP, golpes que recibe cada jugador, SI, 9 hoyos (Front 9 · Out / Back 9 · In), equipos de 3 en
   Scramble (30/20/10 o a mano), Stableford con puntos propios, copa por equipos. Contra las reglas reales (WHS, R&A),
   no contra lo que dice el código.
4. **Una sola fuente:** lo que «Para jugar» y «Revisar» dicen que falta es exactamente lo que el servidor bloquea al
   iniciar. Busca un caso donde el panel diga «listo» y el inicio falle, o al revés.
5. **Casos borde:** recargar a mitad de un paso, volver atrás, sin señal, doble toque, 0, 1, impar y 100 inscritos,
   invitado sin tee, inscripción cerrada con cupos libres, cambiar a 18 hoyos con matches armados, torneo de un evento.
6. **Regresiones:** `e2e/crear-torneo-toques.spec.ts` (techos 11 / 26 / 6), `e2e/crear-torneo-de-punta-a-punta.spec.ts`,
   `organizar-campeonato-*` y `simulacion-lb-*`, uno a la vez. Inicia un torneo, anota un hoyo y mira el leaderboard.
7. **Accesibilidad y copy:** táctil ≥ 44 px, contraste AA compositado, foco visible, español de Chile sin voseo,
   jerga de golf sin traducir.

## Cómo reportar

- Un issue por hallazgo en GitHub con el label `revision-nocturna`: título corto, pasos para reproducirlo, qué se
  esperaba según el mockup o la regla, la captura y el PR que lo introdujo. Antes de abrirlo busca si ya existe.
- Si el hallazgo es de un PR abierto, coméntalo también en el PR.
- Al terminar, agrega a `$CEO_LOGS/revision-crear-torneo.md`: qué revisaste, los issues abiertos y lo que no
  alcanzaste a mirar. Solo hechos comprobados; si no pudiste verificar algo, dilo.
- Nunca datos de prueba en producción. Nada de SQL de escritura. No borres ni edites nada del repo.
