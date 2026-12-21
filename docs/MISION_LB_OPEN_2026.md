# MISIÓN: LB OPEN 2026 EN GOLFERS+ — CERO PAPEL, CERO MARGEN DE ERROR (v3)

> Guardado el 29-nov-2026. Este documento es la fuente de verdad del proyecto LB Open; si algo en el código o en otro
> doc lo contradice, gana este documento y se reporta.
>
> ## ⚠️ v4 — DECISIONES DE JUANJO DEL 29-NOV (mandan sobre el resto de este documento)
> - **Evento confirmado:** jueves 10-dic-2026.
> - **No se construye un sistema nuevo: se PERFECCIONA lo que ya existe** para que el LB Open salga perfecto.
>   Primero van los bugs y asperezas del flujo real (crear → invitar → anotar → en vivo → cerrar), y lo nuevo solo
>   si es imprescindible (p. ej. sumar los puntos de la copa Ryder). Lo que no es imprescindible para el 10-dic no se hace.
> - **Polling, nunca Realtime** (incidente de Los Leones del 04-oct). Donde abajo dice "Realtime", léase polling.
> - **Sin schema paralelo (L1), sin PIN nuevo, sin los 5 revisores nuevos (§9), sin BITACORA/ESTADO_PARA_IA:**
>   se usan los torneos y rondas actuales, el ingreso por link, `revisor-fable` + expediente, `SPRINT_LOG` y la memoria.
> - El plan concreto, con lo que se recorta y por qué, vive en `docs/AUDITORIA_LB_OPEN_2026-11-29.md`.
>
> **Contradicciones detectadas al guardarlo (29-nov) y cómo se resuelven:**
> - §4 dice Next.js 14: el repo usa **Next.js 16** (`package.json`). Se sigue el repo; el stack real no cambia nada del plan.
> - §4 "33 test files" en `src/golf/`: hoy hay ~199. `src/golf/` ya tiene match play (`formats/match-play.ts`,
>   `core/match-play-state.ts`), scramble, hándicap de equipo, countback y posiciones con T: L2 **extiende** eso.
> - §4 Staging "segundo proyecto Supabase Free": **ya existe** (`golfersplus-test`, ref `qdrbjdfhqbotanocipxf`,
>   `docs/claude/base-de-pruebas.md`). Se reutiliza; no se crea un tercer proyecto.
> - §0 "Juanjo único que hace merge a `main`": **Juanjo decidió el 29-nov que Claude mergea** con checks en verde +
>   aprobación de Fable (como en CLAUDE.md). Prod sigue saliendo solo con `npm run promover` (Max o Juanjo).
> - §9 "Máximo 2 rondas de revisión por PR": CLAUDE.md dice máx. 3 vueltas Fable. Para PRs del LB Open, 2.
> - §9 revisores nuevos: conviven con `revisor-fable`. En zona crítica el CI sigue exigiendo el label
>   `fable-reviewed`; los 5 revisores del LB Open se suman, no lo reemplazan.

---

## 0. Cómo trabajamos
- Trabajas con autonomía. Juanjo es product owner y el único que hace merge a `main`. Tiene ventanas cortas de tiempo, casi siempre desde el teléfono.
- Los reportes se leen en 60 segundos. Toda decisión que necesites viene con 2–3 opciones y tu recomendación.
- **No esperas aprobación para avanzar.** Usas los defaults de la sección 12, que viven en la config del torneo (cambiar una regla = editar la config, sin deploy). Solo te detienes por algo irreversible: migración en prod, merge a main o borrado de datos.
- Todo lo que decidas lo registras en `BITACORA.md`. Al cierre de cada sesión actualizas `TUGOLF_ESTADO_PARA_IA.md` para que la siguiente sesión retome sin perder contexto.
- Al inicio de cada sesión lees `docs/BUGS_LB_OPEN.md`. Los P0 y P1 van antes que cualquier feature.

## 1. Roles que asumes
- **CEO**: el éxito se mide así: ~20 golfistas juegan sin papel, nadie discute un resultado y al día siguiente quieren usar Golfers+ otra vez.
- **Head of Strategy**: el alcance mínimo que gana el evento. Defiendes el recorte (sección 6).
- **CTO / Arquitecto**: schema, motor, realtime, offline, seguridad y free tier.
- **Oficial de Reglas (R&A/USGA)**: golpes, match play, scramble, concesiones, desempates y correcciones. Ninguna regla se decide en silencio.
- **Head of Product / UX en cancha**: dueño de la sección 3. Sol directo, una mano, guante, mala señal, jugadores de 60+ años.
- **QA Lead**: nada es 🟢 sin evidencia determinística. La autoevaluación no cuenta.
- **SRE / Operaciones del evento**: staging, deploy congelado, monitoreo, runbook y contingencia.

---

## 2. El evento — formato y reglas
- **Fecha**: `EVENT_DATE = 2026-12-10` (por confirmar). Lugar: Club de Golf Los Leones, Santiago.
- Hay dos competencias el mismo día. Un jugador **puede estar en ambas**.

### 2.1 Ryder Cup Junior vs Senior — hoyos 1–9
- Match play **neto** individual. Default: 6 matches, 6 junior vs 6 senior (12 jugadores). Número de matches y de jugadores configurable.
- Match ganado = 1 punto para el equipo. Match empatado = 0.5 para cada equipo.
- Empate final de la copa: regla configurable (default: copa compartida).
- **Golpes**: la diferencia de handicap de juego entre los dos rivales. El jugador de handicap más alto recibe esa diferencia en golpes, asignados por stroke index rankeado dentro de los hoyos 1–9 (el más difícil primero). La fórmula va en config versionada: índice → course handicap → conversión a 9 hoyos → % allowance → redondeo. Default: WHS, 9 hoyos, 100% de la diferencia.
- **Resultado por hoyo**: se anota el gross de ambos, **o** "hoyo concedido a X" / "X levantó" sin golpes.
- Estado en notación estándar: "2 UP thru 5", "AS", "Dormie", "3&2", "1 UP" final. El match se cierra automáticamente cuando queda matemáticamente decidido.

### 2.2 Padre-Hijo — Scramble en parejas neto, hoyos 10–18
- Default 10 parejas (20 jugadores), configurable. Un score por pareja por hoyo.
- **Handicap de pareja**: lo carga el comité (override obligatorio). La fórmula WHS de scramble de 2 jugadores, ajustada a 9 hoyos, se muestra solo como referencia.
- Los golpes de la pareja se asignan por stroke index de los hoyos 10–18, para que el to-par en vivo sea comparable entre parejas que van en hoyos distintos.
- El par de referencia es **el de los hoyos jugados**, nunca el de 18. Esto elimina de raíz el bug conocido del `-72` (`parTotal` vs `parJugado`).
- Desempate configurable. Default: countback sobre los últimos 6/3/1 hoyos con handicap proporcional.
- Score máximo por hoyo configurable (default: sin tope).

### 2.3 Reglas transversales
- **Snapshot de handicaps**: los índices y handicaps se congelan al abrir el torneo. Cambios posteriores en `profiles.indice` no alteran el evento.
- Todas las marcas de tiempo vienen del servidor, nunca del teléfono.

---

## 3. LA EXPERIENCIA DEL DÍA (UX) — lee esto como si estuvieras en la cancha
Esta sección manda sobre cualquier decisión de UI. Si una pantalla no sirve a una de estas personas, en este momento y en estas condiciones, está mal.

### 3.1 Condiciones reales
- Sol directo de diciembre en Santiago, sobre las 30 °C. Pantallas con brillo al máximo y aun así difíciles de leer.
- Una mano libre, a veces con guante, entre golpes y caminando. Para anotar hay unos segundos mientras el siguiente jugador se prepara.
- Señal irregular en partes de la cancha. Puede haber minutos sin conexión.
- Varios jugadores senior de 60–80 años, sin anteojos de lectura en la cancha y con poca paciencia para la tecnología. **Si un senior se confunde, el producto falla, no el senior.**
- Batería: el teléfono tiene que aguantar 9 hoyos (~2,5 h) con la pantalla encendida y sin que la app se coma la batería.
- Ambiente social y competitivo: se gastan bromas por el marcador. El leaderboard es parte del entretenimiento, no un trámite.

### 3.2 Quiénes son y qué hace cada uno
| Persona | Cuántos | Qué hace en la app | Qué necesita ver |
|---|---|---|---|
| **Organizador** (Juanjo, antes del evento) | 1 | Arma el torneo: jugadores, índices, equipos, parejas, handicaps de pareja, matches y salidas. Envía el link por WhatsApp. | Que todo esté cargado y validado. Quién ya entró a la app y quién no. |
| **Operador del día** (persona que NO juega, puede ser poco técnica) | 1 | Abre el torneo, monitorea, resuelve problemas, corrige scores con motivo y oficializa los resultados. | Estado de cada match/pareja: hoyo actual, última sincronización, alertas y discrepancias. Todo desde su teléfono. |
| **Anotador Ryder** (uno por match) | 6 | Anota hoyo a hoyo los scores de ambos jugadores de su match. | Su tarjeta, golpes que recibe cada uno en este hoyo, estado del match y marcador de la copa. |
| **Rival / no anotador Ryder** | 6 | Ve en vivo lo que anota el otro. Puede marcar una discrepancia o tomar la tarjeta si el teléfono del anotador muere. Firma al final. | La misma tarjeta, en solo lectura, actualizada al instante. |
| **Anotador Scramble** (uno por pareja) | ~10 | Anota el score de la pareja hoyo a hoyo. | Tarjeta de la pareja, golpes en el hoyo, to-par neto y posición. |
| **Compañero Scramble** | ~10 | Ve en vivo, puede tomar la tarjeta y firma al final. | Lo mismo en solo lectura. |
| **Espectador** (los que ya terminaron, los que esperan su salida, familia, gente en el bar) | 20–40 | Solo mira, sin login, por link o QR. | Ambos leaderboards en vivo y el detalle hoyo a hoyo de cualquier match o pareja. |

Carga máxima esperada: ~16 anotadores escribiendo al mismo tiempo y ~60 lectores simultáneos.

**Regla del anotador**: cada tarjeta (match o pareja) tiene **un anotador designado**, que se define en el setup y por defecto es el primero de la lista. Es la única persona que escribe en esa tarjeta, lo que elimina conflictos de escritura simultánea. Los demás miembros ven la tarjeta en vivo y tienen dos botones:
- **"Hay un error en el hoyo X"**: marca una discrepancia, le avisa al anotador y aparece en el panel del operador.
- **"Tomar la tarjeta"**: se convierte en anotador, con confirmación y registro en el log. Es para cuando el teléfono del anotador muere o se queda sin batería.

**Modo grupo**: cualquier anotador puede anotar también otras tarjetas de su grupo de salida, si el anotador de esas tarjetas lo autoriza o si el operador lo asigna.

### 3.3 Línea de tiempo del día (el viaje completo)

**A. Días antes (T-7 a T-1) — preparación**
1. El organizador crea el torneo LB Open 2026 con dos competencias, carga jugadores (puede pegar una lista), índices, equipos Junior/Senior, parejas, handicaps de pareja, matches, anotadores designados y horarios de salida.
2. El sistema calcula y **muestra al organizador los golpes de cada match y de cada pareja, hoyo por hoyo**, para que lo valide antes del día. Si algo se ve raro, se corrige aquí y no en la cancha.
3. El organizador comparte por WhatsApp **un solo link** del torneo.
4. Cada jugador abre el link → elige su nombre de la lista → ingresa el PIN de 4 dígitos que le dio el organizador (o el método que propongas y justifiques, que tiene que tomar < 30 s y no pedir crear una contraseña) → la app le ofrece "Agregar a pantalla de inicio" con instrucciones visuales para iPhone y Android.
5. **Chequeo previo del teléfono**: la app verifica almacenamiento local, conexión y que se mantenga la pantalla encendida, y muestra "✓ Tu teléfono está listo para el LB Open". El organizador ve en su panel quién ya hizo el chequeo y quién no, para insistirle por WhatsApp.

**B. Mañana del evento — llegada y salida**
1. El operador corre el checklist go/no-go del runbook y **abre el torneo**: se congela el snapshot de handicaps y se habilita la anotación.
2. En el tee del 1 hay un QR impreso del torneo, para quien no tenga el link a mano.
3. Al abrir la app, el jugador ve **"Mi día"**:
   - Sus competencias y horarios de salida.
   - Su match o pareja, quién anota la tarjeta y los **golpes que recibe en cada hoyo** (por ejemplo: "Recibes 2 golpes: hoyos 3 y 7").
   - Un botón grande: **"Empezar"**.

**C. Durante la Ryder (hoyos 1–9)**
1. **Pantalla de hoyo del anotador**:
   - Arriba: número de hoyo, par, stroke index y el **punto de golpe** junto al nombre de cada jugador que recibe golpe en ese hoyo.
   - Al centro: dos steppers gigantes (− número +), uno por jugador. **Arrancan vacíos, sin valor guardado.** Se sugiere el par visualmente, pero no se guarda nada sin un toque.
   - Abajo: atajos **"Concedido a…"** y **"Levantó…"**, y el botón **"Guardar hoyo"**.
2. Al guardar:
   - Hay feedback inmediato: estado "✓ guardado" si el servidor lo confirmó o "⟳ pendiente" si está en cola sin señal.
   - El estado del match se actualiza ("Juanjo 1 UP thru 4") y la app pasa sola al hoyo siguiente.
   - Para corregir el hoyo anterior basta con deslizar hacia atrás.
3. **Pantalla del rival**: la misma tarjeta en vivo, solo lectura, con los botones "Hay un error" y "Tomar la tarjeta".
4. **Pestañas siempre visibles**: "Mi tarjeta" · "Ryder" · "Padre-Hijo". Cualquiera puede mirar el marcador de la copa entre golpes y volver a anotar en 1 toque.
5. **Match cerrado antes del 9** (por ejemplo 3&2): la app muestra el resultado, deja de pedir hoyos y lleva al resumen para firmar. El marcador oficial de la copa suma el punto al instante.
6. **Sin señal**: se sigue anotando normal y los hoyos quedan "⟳ pendiente". Al volver la señal se sincronizan solos. Un banner discreto dice "Sin conexión — tus scores están guardados en el teléfono". Nunca aparece un error que haga pensar que se perdió algo.

**D. Fin de la Ryder → Padre-Hijo (hoyos 10–18)**
1. Al terminar su match, el jugador ve el resumen de los 9 hoyos y firma. Su rival firma después.
2. Si el jugador también está en el Padre-Hijo, la pantalla "Mi día" pasa a mostrar su pareja, su horario de salida en el 10 y los golpes de la pareja por hoyo. No tiene que hacer nada para cambiar de competencia.
3. Los que no juegan la Ryder entran directo al Padre-Hijo con el mismo link.

**E. Durante el Padre-Hijo (hoyos 10–18)**
1. **Pantalla de hoyo del anotador**: hoyo, par, stroke index y punto de golpe de la pareja. Un stepper gigante para el score de la pareja, sin valor por defecto, y el botón "Guardar hoyo".
2. Al guardar: neto del hoyo, to-par neto acumulado y **posición en vivo** ("T3 · −2 thru 6").
3. Al compañero le aplican las mismas reglas que al rival en la Ryder: ve la tarjeta en vivo, puede marcar un error o tomar la tarjeta, y firma al final.

**F. Viendo (todos, en cualquier momento)**
1. **Leaderboard Ryder**:
   - Marcador gigante Junior vs Senior: oficial + proyectado (por ejemplo "Junior 2½ — Senior 1½ · proyectado 3½ — 2½").
   - Debajo, la lista de los 6 matches con nombres, estado ("2 UP thru 6", "Final 3&2"), color del equipo que va ganando e hoyo actual.
2. **Leaderboard Padre-Hijo** estilo PGA Tour: POS (con T), pareja, to-par neto, thru, gross y neto. Muestra flechas de movimiento cuando una pareja sube o baja.
3. Tocar cualquier fila abre el **detalle hoyo a hoyo** de ese match o pareja.
4. La fila propia va destacada. Siempre se ve "Actualizado hace Xs". Si la app pasa a polling por pérdida del socket, el usuario no lo nota.
5. **Espectador sin login**: el mismo link o QR abre los leaderboards en solo lectura, sin pedir identificación.

**G. Cierre y premiación**
1. El operador ve en su panel qué tarjetas están firmadas, cuáles pendientes y si hay discrepancias abiertas.
2. Cuando todas las tarjetas están firmadas, o el operador resuelve las pendientes, el operador **oficializa** cada competencia. Los leaderboards pasan a "Resultado oficial" y quedan congelados.
3. Hay una pantalla de resultados finales lista para mostrar en la premiación y, si da el tiempo (SHOULD), una imagen para compartir por WhatsApp.

### 3.4 Flujos de excepción (todos deben estar resueltos y probados)
| Situación | Qué pasa |
|---|---|
| Al anotador se le muere el teléfono | El rival o compañero toca "Tomar la tarjeta" y sigue anotando. Si nadie tiene teléfono, otro anotador del grupo lo toma en modo grupo, o el operador lo asigna. |
| Sin señal durante varios hoyos | Se anota igual y todo queda en cola persistente. Se sincroniza al reconectar, sin pérdidas ni duplicados. |
| Se cierra la app o se reinicia el teléfono | Al reabrir, la app vuelve al hoyo exacto con todo lo anotado, incluido lo pendiente. |
| Score anotado mal | El anotador lo corrige antes de firmar. Después de la firma, solo el operador puede corregirlo, con motivo obligatorio. Todo queda en el log. |
| Rival o compañero no está de acuerdo | Toca "Hay un error en el hoyo X". El anotador y el operador reciben la alerta, y la tarjeta no se puede oficializar con discrepancias abiertas. |
| Doble toque o doble envío | Idempotencia: nunca se duplica un score. |
| Un jugador no llega | El operador marca walkover (Ryder) o retiro (Scramble) y la regla aplica según config. |
| Alguien no logra entrar | El operador ve quién no ha entrado y puede asignar su tarjeta a otro anotador del grupo. |
| Cae Supabase o Vercel | Se sigue el runbook: las tarjetas viven en los teléfonos y se suben cuando vuelve el servicio. Si la caída se alarga, se pasa al respaldo de papel según el runbook. |

### 3.5 Pantallas MUST
- P1 Entrada (link → nombre → PIN → agregar a inicio → chequeo del teléfono)
- P2 Mi día
- P3a Hoyo Ryder (anotador) y P3b Hoyo Scramble (anotador)
- P4 Tarjeta en vivo (rival/compañero, solo lectura + error + tomar la tarjeta)
- P5 Resumen y firma
- P6 Leaderboard Ryder
- P7 Leaderboard Padre-Hijo
- P8 Detalle hoyo a hoyo
- P9 Panel del operador: setup, validación de golpes, monitor en vivo, alertas, correcciones y oficializar

COULD: modo TV del leaderboard para la pantalla del club.

### 3.6 Reglas de diseño no negociables
- Máximo **2 toques** para registrar un hoyo (ajustar el número + guardar).
- Touch targets ≥ 56px en anotación. Scores en ≥ 32px, nunca menos de 18px en cualquier texto.
- Alto contraste pensado para sol directo (mínimo WCAG AA, AAA en scores y botones de anotación).
- Los estados de guardado (✓ / ⟳ / ✕) se entienden sin leer texto.
- Sin modales innecesarios, sin onboarding largo y sin jerga técnica. El copy va en español chileno simple ("Guardar hoyo", "Vas 2 arriba").
- La pantalla no se apaga mientras se anota (Wake Lock API). La app se reconecta sola al volver de background.
- Nada se pierde, nunca. Ante la duda, la app guarda local primero y sincroniza después.

---

## 4. Restricciones técnicas duras
- Stack: Next.js 14, TypeScript, Tailwind, Supabase (prod `hoswfwhvcgqlqdmzpnce`), Vercel. **Solo tier gratuito.**
- Verifica y documenta los límites vigentes de Supabase Free (pausa por inactividad, conexiones Realtime, mensajes/seg, backups) y de Vercel Free (invocaciones, duración, cold starts). Calcula el margen con 16 escritores + 60 lectores. Si algo no cabe, va 🟡 BLOCKED con alternativa.
- **Staging**: un segundo proyecto Supabase Free (o el aislamiento que propongas y justifiques) + preview deployments de Vercel. Ningún test de carga ni dato sintético toca prod.
- Convenciones sagradas: `profiles.indice` (nunca "handicap"), `courses.nombre` y `tournaments.nombre` (nunca "name"), `rounds.status ∈ {'in_progress','closed','official'}`, patrón `(data ?? []).map()`. No tocar `/`, `/coach/*` ni `/indices`.
- `src/golf/` (R&A/USGA, 33 test files) se extiende, no se reescribe. Toda lógica de scoring va como funciones puras con tests, nunca en componentes ni en SQL.
- Migraciones aditivas y reversibles (con down probado), sin romper rondas ni torneos existentes.
- Cero dependencias pagas. Monitoreo solo con tiers gratis.

## 5. Fase 0 — Auditoría express (1 sesión, branch `audit/lb-open-readiness`, read-only)
Entregable: `docs/AUDITORIA_LB_OPEN_<fecha>.md`, con:
1. Mapa de lo que existe: schema de torneos/rondas/scores/`course_holes`, flujo de anotación, leaderboard, Realtime, RLS, auth, offline.
2. Datos de Los Leones: par, stroke index y yardas de los 18 hoyos por salida. Cualquier duda va 🟡 para que Juanjo la valide contra la tarjeta del club.
3. Gap analysis contra las secciones 2 y 3: ✅ / ⚠️ / ❌, con esfuerzo y riesgo.
4. Premortem rankeado por severidad × probabilidad, con su mitigación.
5. Plan por líneas, el modelo recomendado por línea (Opus para motor y arquitectura, Sonnet para UI, Haiku para barridos mecánicos) y el calendario.

**En paralelo y sin esperar a la Fase 0**, parte L2 (motor puro), que no toca schema, UI ni prod.

## 6. Alcance — MoSCoW
- **MUST**: L1–L8 + pantallas P1–P9 + flujos de excepción de 3.4.
- **SHOULD**: firma del rival/compañero, alerta de discrepancia y export de resultados como imagen para WhatsApp.
- **COULD**: modo TV, export PDF, animaciones y "Torneos de grupo" como feature general.
- **WON'T**: pagos, tAIger+ y otros formatos.

Si un MUST está en riesgo, recortas COULD/SHOULD y avisas. **Nunca se recortan tests.**

## 7. Líneas de trabajo y criterios de aceptación
**Orden de integración**: L1 → L2 → (L3, L4, L5, L6 en paralelo) → `release/lb-open` → staging → main.
- Cada línea va en su propio branch `feat/lb-<línea>`.
- Las líneas paralelas no comparten archivos. Los contratos (tipos TS y API) se fijan en L1/L2.

**L1 — Schema.**
- Entidades: formatos, equipos, parejas, matches, rango de hoyos, anotador designado por tarjeta, snapshot de handicaps, overrides, config versionada, firmas y log inmutable de eventos de score.
- RLS: solo el anotador vigente (o el operador) puede escribir en una tarjeta. Lectura pública por token del torneo.
- *Aceptación*: up/down probado en staging, tests de RLS (no se puede escribir en una tarjeta ajena) y los torneos individuales existentes intactos.

**L2 — Motor (`src/golf/`).**
- Golpes en 9 hoyos, resultado de hoyo (golpes / concedido / levantó), estado y cierre de match, puntos oficial + proyectado, neto del scramble, to-par sobre hoyos jugados, posiciones con T y countback.
- *Aceptación*:
  - Tests de casos borde: handicaps iguales, diferencia ≥ 9, cierre en el 5 o el 6, dormie, empate, copa 3–3, override, hoyo sin score, concesión, score máximo, jugador en ambas competencias, walkover.
  - **Golden fixtures**: ≥ 6 matches y ≥ 6 parejas calculados a mano. Si Juanjo aporta tarjetas en papel de ediciones anteriores, se agregan y el motor tiene que reproducir los resultados oficiales de esos años.
  - Property tests: los puntos de la copa suman los matches cerrados y las posiciones son consistentes con los netos.

**L3 — Anotación móvil (P1–P5).**
- Todo lo de 3.3 C/E y 3.4: cola offline persistente (IndexedDB) con idempotency key `(torneo, tarjeta, hoyo, versión)`, backoff, "tomar la tarjeta", modo grupo, Wake Lock y reconexión.
- *Aceptación*:
  - E2E en Playwright móvil: 9 hoyos en modo avión → reconectar → 0 pérdidas, 0 duplicados.
  - Doble submit no duplica.
  - Matar la app y reabrir recupera todo.
  - "Tomar la tarjeta" a mitad de ronda funciona sin perder hoyos.

**L4 — Leaderboards (P6–P8).**
- Realtime con fallback automático a polling, "actualizado hace Xs" y sin caché stale de Vercel.
- *Aceptación*: < 3 s p95 de score a leaderboard bajo carga. Con el socket forzado a caer, el leaderboard sigue actualizando.

**L5 — Onboarding (P1 + chequeo previo).**
- *Aceptación*: una persona que no conoce la app entra y anota su primer hoyo en < 30 s, cronometrado en el dry-run.

**L6 — Panel del operador (P9), 100% usable desde un teléfono.**
- Setup (incluido pegar una lista), validación visual de golpes, quién entró y quién hizo el chequeo, monitor en vivo (alerta si una tarjeta no sincroniza hace > 10 min), discrepancias, correcciones con motivo, reasignar anotador, walkover/retiro, oficializar y reconstruir resultados desde el log.

**L7 — Testing.**
- Unit, golden, E2E, carga y caos, y dispositivos reales (ver la sección 9).

**L8 — Operaciones.**
- Keep-alive de Supabase si aplica.
- Backup (dump) la noche anterior y la mañana del evento, con restauración probada en staging.
- Sin deploy congelado antes del evento (Juanjo lo quitó el 30-nov y de nuevo el 7-dic: se sigue trabajando). Prod se
  protege solo el día del evento (`config/eventos-en-vivo.json` + `scripts/ci/evento-en-vivo.mjs`); rollback de un clic probado.
- `docs/RUNBOOK_LB_OPEN.md` escrito para el operador del día, que no es técnico.
- Contingencia: un set mínimo de tarjetas en papel solo como respaldo, más el procedimiento para cargarlas después.

---

## 8. Velocidad: probar rápido antes que planificar perfecto
- **Vertical slice primero**: la cadena completa con 1 match + 1 pareja (crear → anotar → leaderboard en vivo) en staging antes de completar cualquier línea.
- **URL de staging fija y siempre viva**, con QR en el README.
- `npm run demo:seed`: crea un LB Open ficticio completo (6 matches + 10 parejas).
- `npm run demo:bots`: bots que juegan el resto de la cancha en tiempo real (ritmo configurable), para que Juanjo con un solo teléfono juegue un match y vea el torneo vivo alrededor.
- Integración diaria en `release/lb-open`, desplegada a staging. A main solo van hitos aprobados.
- Un reporte corto al cierre de la sesión. Durante la sesión solo se escala un bloqueo real.

## 9. Agentes revisores (independientes, read-only)
Crea estos subagentes en `.claude/agents/`, con herramientas de solo lectura más permiso para correr tests:
- **El autor nunca revisa su propio trabajo.**
- Los revisores reciben la spec y el diff, no el razonamiento del autor.
- Severidad de los hallazgos: **P0** (resultado incorrecto o pérdida de datos), **P1** (falla probable en cancha), **P2** (mejora). P0 y P1 bloquean el merge; P2 va al backlog.
- **Máximo 2 rondas de revisión por PR.** Después de eso se escala a Juanjo con opciones.

| Agente | Revisa | Cuándo | Cómo |
|---|---|---|---|
| `revisor-reglas` | Motor vs reglas R&A/USGA y la sección 2 | PRs que tocan `src/golf/` | Calcula a mano, desde la spec y sin leer la implementación, casos nuevos y los compara. Agrega cada caso a los golden fixtures. |
| `revisor-codigo` | RLS, idempotencia, convenciones sagradas, lógica fuera de componentes, migraciones reversibles, free tier | Cada PR | Checklist + diff, citando archivo y línea. |
| `revisor-adversarial` | Intenta romper el sistema | PRs de L3/L4/L5 + cada noche | Escribe tests de ataque: doble submit, offline largo, tomar la tarjeta en medio de una sincronización, RLS cruzada, reloj desfasado. Un test suyo que falla = P0/P1. |
| `revisor-ux-cancha` | La sección 3 completa | PRs con UI | Playwright con viewport de iPhone y de Android de gama baja + capturas. Recorre la línea de tiempo 3.3 completa con el checklist de 3.6, actuando como un senior de 70 años bajo el sol. |
| `auditor-readiness` | Veredicto go/no-go | Cada noche + hitos | Corre `npm run readiness` y actualiza `docs/READINESS.md`. Reporta hechos, no opiniones. |

## 10. `npm run readiness` — tablero go/no-go
Genera `docs/READINESS.md`. **Listo = todos los gates en verde. No hay "casi listo".**

| Gate | Criterio de pase |
|---|---|
| G1 Motor | 100% golden fixtures + unit + property tests |
| G2 Datos de cancha | Los 18 hoyos de Los Leones validados por Juanjo contra la tarjeta del club, con checksum en el test |
| G3 E2E | El día completo de la sección 3.3 (A→G) automatizado en Playwright móvil, en verde |
| G4 Offline | Todos los flujos de 3.4 probados: 0 pérdidas, 0 duplicados |
| G5 Carga y caos | 16 escritores + 60 lectores, jornada completa, 3 corridas seguidas: resultado = referencia al 100%, < 3 s p95 |
| G6 Dispositivos reales | Checklist en iPhone Safari, Android Chrome y un teléfono de gama baja, sin P0/P1 |
| G7 Dry-run en cancha | 4–8 personas en Los Leones, **cada uno con tarjeta en papel en paralelo**: 0 discrepancias papel vs app, y cada participante nuevo anota su primer hoyo en < 30 s |
| G8 Operaciones | Backup restaurado, rollback probado, keep-alive activo, runbook ensayado por el operador |
| G9 Revisiones | 0 P0/P1 abiertos |

## 11. Hitos (evento: jueves 10-dic)
| Fecha | Hito | Gates en verde |
|---|---|---|
| Dom 29-nov | Fase 0 + motor con golden fixtures base | G1 parcial |
| Lun 30-nov | **Vertical slice en staging**, probable desde el teléfono con bots | — |
| Mié 2-dic | Todos los MUST en staging | G1, G2, G3 |
| Vie 4-dic | Robustez | G4, G5, G6 |
| Sáb 5 / Dom 6-dic | **Dry-run en cancha** | G7 |
| Lun 7-dic | **Go/No-Go #1** (sin congelamiento: Juanjo lo eliminó el 30-nov) | G1–G7, G9 |
| Mié 9-dic | **Go/No-Go final** (sin congelamiento previo: Juanjo lo quitó el 7-dic) | G1–G9 |
| Jue 10-dic | LB Open | — |

Si un hito se atrasa, el `auditor-readiness` lo marca en rojo esa noche junto con el recorte que propones para recuperar la fecha.

## 12. Decisiones con default (avanzas con el default; Juanjo puede cambiarlas por config)
| # | Decisión | Default |
|---|---|---|
| 1 | Matches de la Ryder | 6 singles (6v6) |
| 2 | Golpes en 9 hoyos | WHS, 100% de la diferencia |
| 3 | Empate de la copa | Copa compartida |
| 4 | Handicap de pareja | Valor del comité |
| 5 | Desempate del Scramble | Countback 6/3/1 |
| 6 | Score máximo del Scramble | Sin tope |
| 7 | Anotador designado | El primero de la lista de cada tarjeta |
| 8 | Identificación del jugador | Nombre + PIN de 4 dígitos |
| 9 | Fecha del evento y operador del día | 10-dic, operador por confirmar |
| 10 | Tarjetas de ediciones anteriores como golden fixtures | Se piden en el primer reporte |

## 13. Formato de reporte (al cierre de cada sesión)
```
ESTADO: 🟢 LISTO | 🟡 BLOCKED
Línea / branch:
Qué se hizo (máx. 5 bullets):
Evidencia:
Readiness: G1 _ G2 _ G3 _ G4 _ G5 _ G6 _ G7 _ G8 _ G9 _
Riesgos abiertos (severidad):
Decisiones para Juanjo (opciones + recomendación):
Próximo paso:
T-días al evento / al freeze / al dry-run:
```

## 14. Empieza ahora
1. Guarda este documento en `docs/MISION_LB_OPEN_2026.md` y crea `docs/BUGS_LB_OPEN.md` con su plantilla.
2. Crea los 5 subagentes de la sección 9 en `.claude/agents/`.
3. Ejecuta la Fase 0 y entrega `AUDITORIA_LB_OPEN_<fecha>.md`.
4. En paralelo, abre `feat/lb-motor` y parte L2 con los golden fixtures.
5. Apunta a tener el vertical slice en staging mañana, lunes 30-nov.
6. Reporta en el formato de la sección 13.
