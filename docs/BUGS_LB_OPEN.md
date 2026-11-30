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
