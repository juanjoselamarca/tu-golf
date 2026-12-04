# Estado: anotador PH 2 parejas por pantalla (fix/lb-v26-ph-salida-claude)

## Hecho
- b1a9a1d6 parte 1 código + unit tests: pantalla-de-la-salida.ts (fuente única), useSalidaDelAnotador (modo 'salida' + tipo),
  salida/ScorerDeLaSalida + TarjetaDeLaSalida + ParejasEnJuego, SharedBallTeamCard cabecera='salida', nombres-de-la-pareja.ts.
  tsc 0, vitest ronda-libre+lib/ronda+lib/torneo 1114 ok. node_modules instalado con npm ci en el worktree (no junction).
- OJO: .claude/estado-ph-salida.md NO está ignorado por git: commitear siempre con `git add <rutas>` (no -A en raíz).

- ed9715ed parte 2 portada: pantallasDeLasTarjetas (misma regla que el scorer), fetchTarjetasQueAnoto trae `salida`,
  etiquetaAnotar(grupos) «Anotar Match 3 y 4»; tests entrada-del-evento + page.test + tarjetas-que-anoto; E2E copa entra por «Anotar Match 3 y 4».
- ee95827c test(e2e-lb) PH en una pantalla. E2E corrida 2: 1 passed (8.3m); juego PH 4 salidas OK, copa OK. PERO el
  oráculo dio P0 «No encontrado»: otro agente (lb-v26-panel / espectador) corrió la simulación en paralelo y su
  limpiar() borró los sim-lb- de la base de pruebas (compartida). Re-correr con la base libre.
- Capturas en .claude/evidencia-v26-ph/ (ph-salida-*, portada-anotador-ph-390.png, portada-anotador-copa-390.png).

- 34927c20 fix canario índices (prop hcp→chip). verify exit 0: 1034 files, 12404 tests ok, build ok, schema ok.
- E2E corrida 3 (base libre): 1 passed (7.9m), 0 P0/P1, oráculo 15 coincidencias.
- Expediente: .claude/expedientes/2026-12-04-13-29.md (~46k tokens, sin --solo).

## Falta
- Nada del encargo. TERMINADO (sin push/PR/revisores, por pedido).

## Decisiones
- Parejas abre la pantalla de la salida solo con ≥2 tarjetas (1 pareja = scorer de siempre). Copa desde 1 (como antes).
- Tras cerrar la última pareja: destino = /ronda-libre/<codigo>?finished=true (el mismo que el clásico).
- Fila de hoyos sin punto dorado; info row sin yardaje (como la copa / diseño).
- Nombres de pila: se corta en el apellido común a todos (si no hay, nombres completos).

## A medio camino

## Parte 2 (pedida por coordinador, commit aparte, después de la parte 1)
Portada evento (`src/app/evento/[slug]/page.tsx`, `src/golf/torneo/entrada-del-evento.ts` entradaDelTorneo→anotar): UN botón por salida
(«Anotar Match 3 y 4»; sin palabra común «Anotar A y B»; href = 1ª tarjeta en orden de salida; sola = como hoy).
MISMO predicado que el scorer (resolver generalizado + seAnotanJuntas). Traer tee_time/hoyo_inicio/holes/formato en fetchTarjetasQueAnoto si hace falta.
Tests en entrada-del-evento.test.ts y src/app/evento/[slug]/page.test.tsx; captura de portada con sesión de anotador. Expediente cubre ambas.
