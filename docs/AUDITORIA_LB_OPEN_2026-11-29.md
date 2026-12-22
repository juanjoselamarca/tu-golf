# Auditoría LB Open 2026 — Fase 0 (29-nov-2026, solo lectura)

> Hecha por `refactor-arquitecto` (Fable) leyendo el código; no se corrió nada. Encuadre de Juanjo: **perfeccionar
> lo que existe**, no construir. Misión: `docs/MISION_LB_OPEN_2026.md` (v4).

## 0. Decisión de base

**Dos contenedores sobre lo que ya existe, no un torneo único.**

- **Ryder (1–9): un torneo `match_play`, 9 hoyos, neto, 6 grupos de 2.** Al iniciar, cada grupo de exactamente 2
  se materializa como tarjeta `match_play` (`src/golf/ronda-libre/formato-tarjeta-de-grupo.ts:12-15`). El torneo de
  9 hoyos juega 1..9 por invariante (`src/golf/leaderboard/team-standings.ts:35-37`).
- **Padre-Hijo (10–18): una ronda libre scramble de "equipos de club"**, con `hoyo_inicio=10`, 9 hoyos, neto,
  hándicap del comité y un celular por equipo. Es el camino que se jugó el 28-nov (#915/#923).
- **Por qué Padre-Hijo no va como torneo:** el torneo no puede jugar 10–18. `materializeGroupScorecard` inserta sin
  `hoyo_inicio` (`src/lib/data/tournaments/startTournament.ts:451-465`). Además, el hándicap de equipo del torneo
  sale de una fórmula y no admite override del comité.
- **Ojo:** en prod existe `lb-open-2026-padre-e-hijo` (mayo), que quedó a medio iniciar. Hay que usar nombre y slug
  nuevos.

## 1. Recorrido del flujo real: qué fallaría en la cancha

### Ryder (torneo match play neto, 9 hoyos)

| # | Paso | Hallazgo | Sev. |
|---|---|---|---|
| R1 | Ver en vivo | El tablero del torneo no muestra ningún match: `src/app/torneo/[slug]/en-vivo/page.tsx:47` pasa `matches={[]}` y `armarTorneoEnVivo` no devuelve matches. Se ve "Aún no hay matches programados". | **P1** |
| R2 | Ver en vivo | No existe la suma de la copa (oficial y proyectada). Los rankings excluyen match play (`src/golf/leaderboard/build-from-ronda-libre.ts:26-28`). | **P1** |
| R3 | Espectador sin login | `/en-vivo` exige sesión. En la página pública, un anónimo en torneo neto ve solo la vista bruta (`src/app/torneo/[slug]/page.tsx:223`, `src/lib/data/tournaments/vista-publica.ts:46-61`), y un match neto visto en bruto puede mostrar otro ganador. | **P0** si se muestra / P1 si se oculta |
| R4 | Crear | El match play neto está detrás de Pro (`src/app/api/torneos/draft/[id]/create-tournament/route.ts:86`). | P1 operativo |
| R5 | Anotar | La tarjeta del grupo nace sin `admin_mode` y manda al scorer individual: cada jugador concede en su propia fila (`score/components/MatchPlayHoleCard.tsx:144-157`). No existe "concedido a X" para un anotador único. | P1 (verificar en el ensayo) |
| R6 | Anotar | Sin sesión, el neto queda "no disponible" (`score/hooks/useRondaScoreData.ts:157-162`). | P1 |
| R7 | Excepciones | No hay walkover. El WD existe (`src/golf/torneo/gestion-en-juego.ts`), pero nada dice a quién va el punto. | P1 (lo resuelve la copa) |
| R8 | Estado del match | Hay dos textos para lo mismo: `match-play.ts:230-419` y `describirMatchState`. | P2 |
| R9 | Iniciar | No hay lock contra dos "Iniciar" a la vez. | P2 |

El motor de match play está sano: cierre automático, dormie y SI rankeado dentro de los hoyos jugados
(`match-play.ts:261`), con tests de 9 hoyos.

### Padre-Hijo (scramble de equipos de club, 10–18)

| # | Paso | Hallazgo | Sev. |
|---|---|---|---|
| P1 | Crear | `MAX_EQUIPOS_DE_CLUB = 4` (`src/golf/ronda-libre/equipos-de-club.ts:18`) y se necesitan ~10. | **P1 bloqueante** |
| P2 | Anotar | "Un celular por equipo" exige cuenta; sin sesión solo se mira (`src/golf/ronda-libre/anotador-de-equipo.ts`). | P1 operativo |
| P3 | Tomar la tarjeta | Solo el creador puede "Liberar" o "Anotarlo yo". | P1 (protocolo) |
| P4 | Desempate | El countback corta por posición en el arreglo (`src/golf/core/countback.ts`). Para 10–18 solo es correcto si los hoyos llegan ordenados 10→18. | P1 hasta que haya test |
| P5 | Hándicap | Solo enteros, sin plus (`equipos-de-club.ts:47-50`). | P2 |
| P6 | To-par | Bien: `totalNeto − parJugado` (`src/golf/formats/scramble.ts:149-150`). Falta verificar `src/lib/ronda/team-ranking.ts:89`. | P2 |
| P7 | Countback | Usa el neto hoyo a hoyo, no el "hándicap proporcional". Es válido, pero hay que avisarle al comité. | P2 |

## 2. Lo mínimo nuevo imprescindible

1. **Función pura de la copa** `src/golf/formats/copa-match-play.ts` (cubre R2 y R7).
2. **Cablear matches y copa al tablero del torneo** por la ruta `/live` existente con `useLivePoll` (cubre R1).
3. **Subir el tope de equipos de club a 12**, con su espejo SQL y la pantalla con 12 filas (cubre P1).
4. **Qué ve el anónimo en el Ryder**: según la decisión D1 (cubre R3).

**Fixtures dorados de Los Leones 1–9.** Ranking de SI dentro del nueve: 4, 7, 9, 2, 8, 1, 5, 3, 6.

| Caso | Resultado esperado |
|---|---|
| Diferencia 3 | Golpes en los hoyos 4, 7 y 9 |
| Diferencia 10 | Uno por hoyo, más un segundo en el 4 |
| 6 matches: 3 cerrados (2–1) y 3 en juego (arriba / AS / abajo) | Oficial 2–1, proyectado 3½–2½ |
| Copa 3–3 | Empate |
| 3½ oficiales con matches todavía abiertos | Copa decidida |

**Casos borde:**
- Adjudicación (walkover/WD) que manda sobre los scores.
- Match cerrado 5&4.
- Un match sin empezar no suma al proyectado.
- Lado invertido.
- AS al 9 vale ½ y ½.
- Countback de scramble 10–18 empatado: los últimos 6 son 13–18.

## 3. Brecha contra la misión original

| Requisito | Estado | Horas | Riesgo |
|---|---|---|---|
| Match play neto 9h, SI dentro del nueve, cierre automático | ✅ | 0 | bajo |
| Conceder hoyo | ⚠️ por jugador | 0 con protocolo / 6 si se construye | medio |
| Copa oficial + proyectada | ❌ | 4 motor + 8 cableado | medio |
| Scramble neto, hándicap del comité, to-par sobre lo jugado | ✅ | 0 | bajo |
| 10 parejas | ❌ (tope 4) | 3–5 | bajo |
| Posiciones con T y countback 6/3/1 | ⚠️ falta test 10–18 | 2 | medio |
| Anotador único, tomar la tarjeta | ⚠️ solo el creador libera | 0 con protocolo | medio |
| Espectador sin login | ✅ Padre-Hijo / ❌ Ryder | 3–6 | alto |
| Corregir con motivo, oficializar | ⚠️ no auditado | ? | ? |
| Anotar sin señal sin pérdida | ⚠️ existe respaldo local, no auditado | 0 + ensayo | alto |
| Snapshot de hándicap | ✅ | 0 | bajo |

## 4. Premortem

| # | Falla | Mitigación |
|---|---|---|
| 1 | El Ryder se ve en bruto o vacío | Punto 2 de §2 + D1 |
| 2 | Sin señal, los pendientes no suben | Ensayo en modo avión + tarjeta de papel de respaldo |
| 3 | Anotadores sin cuenta el jueves | Cuentas y equipos reclamados el miércoles; plan B: el operador anota |
| 4 | Dato de cancha malo | Juanjo valida contra la tarjeta del club antes del 2-dic |
| 5 | Empate mal resuelto en 10–18 | Test dorado |
| 6 | Retiro o walkover sin regla | `adjudicado` en la copa |
| 7 | Cuenta organizadora sin Pro | Verificarlo en el ensayo |
| 8 | Deploy o CI durante el evento | Registrar el evento en `config/eventos-en-vivo.json` (sin congelamiento el 7-dic: Juanjo lo eliminó el 30-nov) |

## 5. Plan por PRs

| PR | Qué | Revisión | Fecha |
|---|---|---|---|
| 1 | Motor: copa + test de countback 10–18 | `revisor-fable` | lun 30 |
| 2 | Tope de equipos de club 4→12 | `revisor-fable` | lun 30 |
| 3 | E2E en la base de pruebas: 1 match + 1 pareja de punta a punta | solo tests | lun 30 |
| 4 | Tablero del torneo: matches + copa por `/live` + D1 | `revisor-fable` | mar 1 – mié 2 |
| 5 | E2E completo: 6 matches + 10 parejas, anónimo, corrección y cierre | solo tests | mié 2 |
| — | Ensayo sáb 5 / dom 6; solo arreglos P0/P1 | — | freeze lun 7 |

### No se hace (recortado)

- **Por decisión de Juanjo:**
  - Realtime.
  - PIN.
  - Schema paralelo (L1).
  - Los 5 revisores, `npm run readiness` y los bots.
- **No son imprescindibles:**
  - Firmas, alertas de discrepancia y chequeo previo del teléfono.
  - "Mi día" y modo TV.
  - Walkover como UI y hándicap decimal o plus.
  - Unificar los dos textos del match, countback proporcional y lock de inicio.
  - Torneos que jueguen 10–18.

## 6. Cancha Los Leones

- **Coherente:** par 36+36=72; SI es permutación 1–18 (impares en la ida, pares en la vuelta). Ranking 10–18:
  13, 15, 12, 16, 17, 18, 10, 14, 11.
- **🟡 Para validar contra la tarjeta del club:**
  - Hoyo 4 (par 5) como SI 1 y hoyo 5 (par 4, 465 yd) como SI 13.
  - DAMAS con el mismo SI y las mismas yardas que VARONES.
  - Yardas en "pendiente_auditoria".
  - Course rating y slope de 9 hoyos por tee y género.
  - Faltan por leer 16 hoyos de VARONES.

## Decisiones para Juanjo

- **D1. Qué ve el espectador sin cuenta en el Ryder.**
  - (a) Neto abierto.
  - (b) Solo con cuenta.
  - (c) Solo la copa y el estado de cada match ("2 UP con 3 por jugar"), sin hándicaps. **Recomendada.**
- **D2. Quién anota cada match.**
  - (a) Cada jugador su fila, como hoy, más un protocolo impreso. **Recomendada; se revisa tras el ensayo.**
  - (b) Construir el anotador único con "concedido a X".
- **D3. Anotadores de Padre-Hijo.**
  - (a) 10 cuentas creadas antes del miércoles. **Recomendada.**
  - (b) El operador anota todo, como plan B ensayado.

## Qué no se alcanzó a ver (siguiente auditoría)

- **Guardado sin señal del scorer** (`useGrupoScoreSave.ts`, `useTeamScoreSave.ts`, `useScoreSave.ts`). Es el
  mayor riesgo sin revisar.
- **Cierre, oficialización y "corregir con motivo"** del torneo.
- **Cache de `/live`** e invitados por link (`GuestClaim.tsx`).
- **Cómo se asigna Junior o Senior** a cada jugador.
- **Hándicap de juego a 9 hoyos** y el orden de los hoyos que llegan al countback.
- **RLS y el espejo SQL** del tope de equipos.
