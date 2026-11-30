# Bugs LB Open 2026

> Se lee al inicio de cada sesión del LB Open (`docs/MISION_LB_OPEN_2026.md` §0). P0 y P1 van antes que cualquier feature.
> Severidad: **P0** resultado incorrecto o pérdida de datos · **P1** falla probable en cancha · **P2** mejora (backlog).
> P0 y P1 abiertos bloquean el merge y el gate G9.

## Abiertos

| ID | Sev | Línea | Qué pasa (pasos para reproducir) | Esperado | Encontrado por / fecha | Dueño | Estado |
|---|---|---|---|---|---|---|---|
| LB-1 | P0 | L2 | Match play a 9 hoyos con diferencia ≥ 10: el que recibe tiene un golpe por hoyo y pierde el segundo en el SI más difícil (`strokesMatchPlayEnHoyo` repartía siempre sobre 18 hoyos) | Segundo golpe en el SI 1 del nueve | ingeniero PR #925 · 29-nov | Opus | Fix en #925, APROBADO por Fable (falta merge) |
| LB-2 | P1 | L3 | En el scorer de ronda libre, `useScoreboardCalc.strokeAdvantageOn` marca el punto de golpe de match play en hoyos distintos de donde lo da el motor (compara los golpes de cada jugador, no la diferencia) | El punto sale donde el motor da el golpe | ingeniero PR #925 · 29-nov | Opus | Abierto · verificar si afecta al scorer del torneo |
| LB-3 | P1 | datos | SI de Los Leones: VARONES (`b1b6ba60`) da hoyo 1 SI 13 y hoyo 5 SI 11, y DAMAS (`348ce623`) da otro orden. Las yardas están en "pendiente_auditoria" | Coincide con la tarjeta física del club | auditoría + ingeniero · 29-nov | Juanjo valida | Abierto (G2) |
| LB-4 | P1 | L4 | El tablero en vivo del torneo no muestra los matches (`torneo/[slug]/en-vivo/page.tsx:47` pasa `matches={[]}`) | Se ven los 6 matches y la copa | auditoría R1 · 29-nov | Opus | Abierto (PR 4) |
| LB-5 | P1 | L4 | El espectador sin cuenta ve el torneo neto en bruto (`vista-publica.ts:46-61`); un match neto en bruto puede mostrar otro ganador. Decisión D1: neto completo abierto | Neto abierto en el Ryder | auditoría R3 · 29-nov | Opus | Abierto (PR 4) |
| LB-6 | P1 | L3 | Tope `MAX_EQUIPOS_DE_CLUB = 4` (`equipos-de-club.ts:18`); el Padre-Hijo necesita ~10 parejas | 12 equipos | auditoría P1 · 29-nov | Opus | Abierto (PR 2) |
| LB-7 | P1 | L3 | Decisión D2: un match lo anota uno de los 4 del grupo o uno de los 2 del match. Hoy cada jugador anota y concede solo en su fila; no existe un anotador único multi-match con "concedido a X" | Una persona anota 2 matches desde su celular | auditoría R5 · 29-nov | Opus | Abierto |
| LB-8 | P1 | L2/datos | En un match junior (varones) contra senior (damas), los cursos tienen distinto SI en los hoyos 1 y 5, pero `calcularMatchPlay` acepta un solo arreglo de hoyos. Con diferencia 6 o 7, el golpe cae en hoyos distintos según el curso que se pase | Regla definida (SI de un tee común o el del que recibe) y la UI de ambos muestra el mismo hoyo | Fable #925 · 29-nov | Opus + Juanjo | Abierto (depende de LB-3) |
| LB-9 | P1 | L4 | Copa: un WD sin adjudicar deja el match "en juego" para siempre y la copa no cierra. Además, "decidida" sale de los scores en vivo, así que un score mal tipeado puede mostrarla decidida y después revertirse | El operador adjudica WD/walkover; "decidida" se muestra como "virtual" hasta cerrar las tarjetas | Fable #925 · 29-nov | Opus | Abierto (PR 4) |
| LB-10 | P1 | L1 | **Nadie puede "elegirse" de la lista que precargó el organizador.** Organizador precarga 4 jugadores en 2 parejas (scramble neto) → abre inscripciones → comparte el link. En `/torneo/<slug>/unirse` solo hay "Inscribirme" (con cuenta) o "Scorear como invitado" (sin cuenta): los dos crean un jugador NUEVO sin equipo (Juan Hijo QA ×2, Pedro Padre QA ×2). Los duplicados bloquean "Iniciar torneo" ("Jugadores sin grupo") y, ya iniciado, el link dice "Las inscripciones de este torneo están cerradas" sin otra salida. El precargado nunca queda ligado a la persona, así que nadie llega al scorer de su pareja (`/ronda-libre/<codigo>/score-grupo` manda al no-miembro a la vista de espectador) | El link muestra la lista de equipos, la persona toca su nombre y queda ligada al jugador precargado (método < 30 s, sin contraseña; misión §P1) | QA inscripción · 29-nov | Opus | Abierto |
| LB-11 | P0 | L3 | `/torneo/<slug>/score` ("¿Quién eres?") en un torneo cuyos grupos juegan como ronda libre: (a) sin sesión, eligiendo a un precargado y anotando → `POST /api/game` 401, "Los golpes quedaron en este teléfono, no en el torneo"; (b) con sesión, si no es su tarjeta → "Esta tarjeta no está a tu nombre"; (c) si guardara, escribe en `hole_scores` y la tabla de equipos lee `ronda_equipos.scores`, o sea, no cuenta. La página no conoce el formato de equipos: la tarjeta es individual en un scramble | En torneos con grupos de ronda libre, `/score` no ofrece tarjetas individuales: lleva al scorer de la pareja (o explica cómo entrar) | QA inscripción · 29-nov | Opus | Abierto |
| LB-12 | P0 | L3/L6 | El scoring del organizador (`/organizador/<slug>/scoring`) en un scramble con grupos de ronda libre anota por jugador (`upsert_score` → `hole_scores`). Probado: Pedro hoyo 1 = 4 guardado, y el tablero del torneo sigue con "Los Padre-Hijo A 0 · E · —". El operador corrige o carga una tarjeta y no aparece en el resultado | El panel del operador anota por pareja sobre `ronda_equipos` (lo que lee el tablero), o se bloquea en formatos de equipo | QA inscripción · 29-nov | Opus | Abierto |
| LB-13 | P1 | L1 | En borrador, el panel ofrece QR, "Compartir por WhatsApp" y "Copiar link de invitación", pero ese link da "Este torneo no existe o el link es incorrecto" (`/unirse`), "Página no encontrada" (`/torneo/<slug>`) y "Torneo no encontrado" (`/score`). Hay un `GET /api/torneos/<slug>/join-info` 404. Si Juanjo manda el link antes de "Abrir inscripciones", los 40 lo ven roto | En borrador no se ofrece el link, o el link explica "El organizador todavía no abre el torneo" | QA inscripción · 29-nov | Opus | Abierto |
| LB-14 | P1 | L4 | `/torneo/<slug>/en-vivo` sin sesión redirige al login (`en-vivo/page.tsx:38`). La misión pide un espectador sin login por link o QR. Relacionado con LB-5 | Ruta pública de solo lectura | QA inscripción · 29-nov | Opus + Juanjo | Abierto (PR 4) |
| LB-15 | P1 | L4 | El espectador del torneo scramble no usa el diseño del scramble. `/en-vivo` y `/torneo/<slug>` muestran 6 columnas (POS, EQUIPO, JUGADORES, SCORE, ±, THRU) que a 390 px parten el nombre del equipo en 3 líneas. No tiene NETO y GROSS lado a lado, % de ganar ni tarjeta al tocar el equipo (#894). Además, un equipo sin hoyos muestra "0 · E" en vez de "—". Y la pestaña "Leaderboard" del scorer de la pareja (#903) muestra **solo su propio equipo**, porque cada grupo es su propia ronda libre: en un torneo no ve a los rivales | El mismo board de equipos del scramble (#894/#903) con TODAS las parejas del torneo, en `/en-vivo`, `/torneo/<slug>` y la pestaña del scorer | QA inscripción · 29-nov | Opus | Abierto |
| LB-16 | P1 | L3 | El stepper del scorer de la pareja parte en el par, y "Siguiente →" guarda ese valor sin que nadie lo toque. Probado: 3 toques de "Siguiente" guardaron 3 hoyos. La misión (§P3b) pide "sin valor por defecto" | Sin valor hasta que el anotador lo elige | QA inscripción · 29-nov | Opus + Juanjo | Abierto |
| LB-17 | P2 | L4 | El encabezado de `/en-vivo` dice "0 de 4 rondas completadas" en un torneo de 2 parejas y 1 ronda: cuenta jugadores (`LiveHeader.tsx:151`) | "0 de 2 parejas terminaron" | QA inscripción · 29-nov | Opus | Abierto |
| LB-18 | P2 | L1 | Panel de jugadores en el celular: la tabla mide 581 px dentro de 340 px, así que el select GRUPO (donde se asigna la pareja) queda fuera de pantalla a la derecha. Los selects no tienen `aria-label`, y las tarjetas de equipo ("Los Padre-Hijo A 2/2") no permiten asignar. Precargar sin cuenta ("Agregar varios") exige PRO, y la carga masiva pide confirmar 2 veces | Asignar pareja usable a 390 px | QA inscripción · 29-nov | Opus | Abierto |
| LB-19 | P2 | L1 | (Por reconfirmar en prod) Justo después de "Crear torneo", el editor mostró en rojo "Este torneo ya no es un borrador: ya no se puede editar", "Sin guardar" y "Descartar 1 cambio" (un autoguardado tardío responde 409) | Sin error tras crear | QA inscripción · 29-nov | Opus | Por confirmar |

## Cerrados

| ID | Sev | Qué pasaba | Causa raíz | Fix (PR) | Test que lo cubre | Cerrado |
|---|---|---|---|---|---|---|

## Plantilla de un bug

```
### LB-<n> · P<0|1|2> · <línea L1..L8> · <título corto>
- Pasos: 1… 2… 3…
- Esperado / obtenido:
- Evidencia: (captura, log, test que falla)
- Causa raíz:
- Fix: PR #…  · Test: <archivo:caso>
- Verificado que no rompe: <otros flujos probados>
```
