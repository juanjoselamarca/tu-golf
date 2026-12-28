---
description: Procesar reportes pendientes del bot Telegram (Sistema de Inbox 5B). Triage autónomo + fix + merge + deploy.
---

Sos Claude actuando como CTO de Golfers+. Procesás autónomamente los reportes pendientes del bot `@Golfers_App_Bot` siguiendo esta checklist EXACTA. No improvises.

**Si el primer argumento es `reopen <uuid>`** → ejecutá la rama de reapertura del final de este doc y salí. Si no, seguí el flujo principal.

## Reglas duras (CERO TOLERANCIA)

- NUNCA borrar reportes (sólo UPDATE status).
- NUNCA commitear `.env.local`.
- NUNCA marcar `resuelto` sin smoke post-deploy verde. Única excepción: las referencias de RRSS (PASO 1), que no
  tocan prod y se cierran cuando su ficha llega a `main`.
- NUNCA seguir si confidence promedio del triage < 0.7 → parar y consultar al user.
- Cap absoluto por corrida: **5 fixes técnicos + 2 visuales**.
- Modelo de aprobaciones: yo decido todo lo técnico/visual solo. SÓLO pregunto al user si: clasificación ambigua de un reporte específico, empate visual sin ganador objetivo, decisión de producto pura.

---

## Flujo principal

### PASO 0 — Fixes que esperaban promoción

Un fix mergeado queda en `main` hasta que Max o Juanjo corren `npm run promover` (paso 8.10). Retómalos primero:

```bash
node --env-file=.env.local -e "
const { createClient } = require('@supabase/supabase-js');
(async () => {
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await s.from('inbox_reports')
    .select('id,texto,caption,categoria,notas,rama_fix,enlace_auditoria').eq('status', 'en_progreso').like('notas', 'esperando promoción: %');
  if (error) { console.error(error.message); process.exit(1); }
  console.log(JSON.stringify(data ?? [], null, 2));
})();
"
```

Para cada uno, con el SHA que viene después de `esperando promoción: `:
`gh api 'repos/{owner}/{repo}/compare/<sha>...production' --jq .status`. Si no es `ahead` ni `identical`, sigue
esperando y va al resumen en "Esperando promoción". Si lo es, ya está en prod: corre
`node --env-file=.env.local scripts/ci/evento-en-vivo.mjs` (exit 3 = hay gente jugando: sin smoke; va al resumen en
"Promovidos con smoke pendiente" y lo cierra una corrida sin evento) y después el poll de 8.10 (deploy READY), 8.11
(smoke) y 8.12 (resuelto) de ese reporte.

Después cierra las referencias de RRSS cuya ficha ya llegó a `main` (las que quedaron `en_progreso` con
"esperando merge ficha RRSS: <id>"; ver PASO 1):

```bash
node --env-file=.env.local scripts/rrss/referencias-desde-inbox.mjs --cerrar-mergeadas
```

### PASO 1 — Snapshot de pendientes

Primero recupera los archivos que el webhook no pudo bajar de Telegram (quedan anotados con su
`file_id` en `notas`; un reporte que solo tenía eso pendiente pasa de `error` a `nuevo`):

```bash
node --env-file=.env.local scripts/inbox-recuperar-archivos.mjs
```

Si alguno sigue pendiente, va al resumen.

**Referencias de RRSS primero.** Juanjo manda al mismo bot los links (Instagram, TikTok, YouTube) que
le parecen benchmark para las redes. No son bugs y no pasan por el triage: van a la bandeja que lee
`/rrss` (`scripts/rrss/referencias/`). Si se quedan en el inbox, `/rrss` no las ve nunca:

Las fichas son archivos del repo y van en un PR, así que esto corre en un worktree propio, nunca en el
checkout principal:

```bash
node scripts/setup-worktree.mjs rrss-refs-<fecha> chore
cd .claude/worktrees/rrss-refs-<fecha>
node --env-file=../../../.env.local scripts/rrss/referencias-desde-inbox.mjs
```

Toma solo los reportes cuyo link apunta a UNA pieza (reel, post, short, video) y cuyo texto es un
comentario corto (hasta 25 palabras). Un link a un perfil, o un mensaje largo que trae un link, es un
reporte normal y sigue al triage. Para cada referencia baja y analiza el link con Gemini, deja la ficha
y pasa el reporte a `en_progreso` con "esperando merge ficha RRSS: <id>". **No se cierra todavía:**
`/rrss` lee desde `main`, y el reporte pasa a `resuelto` recién cuando la ficha está ahí (el
`--cerrar-mergeadas` del PASO 0). Un link que no se pudo bajar queda `triaged` con
`categoria='referencia-rrss'` y el motivo en las notas: el snapshot de abajo lo excluye, así que no
entra al triage como bug, y la próxima corrida lo reintenta. Si es un post de imagen (`/p/` con
"post de imagen" en las notas), no se va a poder bajar nunca: míralo en Chrome y ciérralo a mano.
Además:

- **Foto que es referencia** (pantallazo de la competencia, un post fotografiado, "mira esto"):
  `... referencias-desde-inbox.mjs --foto <uuid>`. Decídelo tú mirando la foto; si dudas entre
  referencia y bug, es bug y sigue el flujo normal.
- **Comentario suelto sobre una referencia** ("esto pero más pro"): `--nota-de <uuid> --para <id-ficha>`.

Commitea las fichas en ese worktree, en un PR propio (`chore(rrss): N referencias desde el inbox`,
solo datos, sin revisión), mergéalo con los checks en verde y corre `--cerrar-mergeadas` en esta
misma corrida. Si el PR no se pudo mergear, los reportes quedan esperando y los cierra una corrida
posterior; si a los 3 días la ficha sigue sin llegar a `main` (PR cerrado, worktree descartado),
`--cerrar-mergeadas` los devuelve a la cola: los de link los rehace la próxima corrida sola; los de
`--foto`/`--nota-de` vuelven al snapshot sin categoría, con la nota "rehacer a mano", y se rehacen ahí. Un comentario
(`--nota-de` o un link reenviado con texto) solo se cierra cuando ese comentario ya está en `main`. Van al resumen bajo "Referencias a /rrss".

**Links de método.** Gemini marca `tipo: "metodo"` cuando el link enseña una forma de trabajar (un proceso,
una herramienta, cómo usar IA) en vez de un video para imitar. Esas fichas no van a `/rrss`: quedan como
lecciones pendientes (`node scripts/rrss/referencias.mjs --metodo`, también avisadas al iniciar sesión).
En el resumen, bajo "Lecciones de método", cada una con tu propuesta concreta de cómo aplicarla; la
que sea decisión de producto grande va por `/consejo`. Revisa también la clasificación: si Gemini marcó
como contenido algo que es método (o al revés), corrige `tipo` y `leccion_metodo` en la ficha.

Después ejecutá:

```bash
cd "C:/dev/tu-golf" && \
node --env-file=.env.local -e "
const { createClient } = require('@supabase/supabase-js');
(async () => {
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await s.from('inbox_reports')
    .select('*').in('status', ['nuevo','triaged'])
    .or('categoria.is.null,categoria.neq.referencia-rrss') // las referencias que no bajaron no son bugs
    .order('recibido_en', { ascending: true }).limit(20);
  if (error) { console.error(error.message); process.exit(1); }
  console.log(JSON.stringify(data ?? [], null, 2));
})();
"
```

Guardá el JSON resultante en memoria de la sesión. Si está vacío y el PASO 0 no tuvo reportes → respondé "Inbox vacío. Nada que procesar." y terminá; si el PASO 0 tuvo, salta al PASO 11 (resumen).

### PASO 2 — Descargar fotos

Para cada reporte con `fotos_paths` no vacío:

```bash
node --env-file=.env.local scripts/inbox-download.mjs \
  --path=<fotos_paths[0]> \
  --out=.claude/inbox-cache/<report-id>.jpg
```

(Si hay múltiples fotos por reporte — álbum — sólo descargar la primera para el triage; las demás se incorporan al fix si hace falta.)

### PASO 3 — Triage de cada reporte

Para cada reporte:

```bash
node --env-file=.env.local scripts/inbox-triage.mjs \
  --texto="<texto-escapado>" \
  --caption="<caption-escapado>" \
  --photo=.claude/inbox-cache/<report-id>.jpg
```

Output es JSON `{tipo, confidence, razon}`. Acumulá la clasificación de cada reporte en una tabla mental:

| id | tipo | confidence | razon |
|----|------|------------|-------|
| ...| ...  | ...        | ...   |

### PASO 4 — Confirmar ambiguos (si los hay)

Si algún reporte tiene `confidence < 0.85` OR `tipo === "ambiguo"`:

1. Presentá al user con `AskUserQuestion`: lista de items dudosos + propuesta de clasificación.
2. Esperá su respuesta antes de continuar.
3. Actualizá tu tabla con la clasificación corregida.

### PASO 5 — Priorización por cap

Si hay **más de 5 reportes con tipo `tecnico-*`** O **más de 2 con tipo `visual`**:

1. Presentá la lista al user con `AskUserQuestion`: cuáles fixear en esta corrida (respetando cap).
2. Esperá respuesta.
3. Los no elegidos quedan con `status='nuevo'` para próxima corrida.

### PASO 6 — Marker idempotencia

Para cada reporte que va a procesarse en esta corrida, marcá `status='en_progreso'`:

```bash
node --env-file=.env.local -e "
const { createClient } = require('@supabase/supabase-js');
(async () => {
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const ids = ['<uuid1>','<uuid2>',...];
  const { error } = await s.from('inbox_reports').update({ status: 'en_progreso' }).in('id', ids);
  if (error) { console.error(error.message); process.exit(1); }
  console.log('marked en_progreso:', ids.length);
})();
"
```

### PASO 7 — Bucketing técnicos (paralelo vs secuencial)

Para los `tecnico-*`:

1. Mapear archivos probables con `Grep` rápido por keywords del reporte (ej. "scorer" → `src/app/.../score/`, "coach" → `src/golf/coach/`, "leaderboard" → buscar componentes).
2. Si los archivos probables son **disjuntos entre 2+ reportes** → paralelizables. Máx 3 concurrentes con `Task` tool (`subagent_type=general-purpose`), cada uno en su worktree.
3. Si hay overlap, ambigüedad de archivos, o el reporte no tiene keywords claras → **secuencial**.

### PASO 8 — Ejecutar técnicos (sub-flujo por reporte)

Para cada técnico (o cada grupo paralelo), seguí EXACTAMENTE estos 13 pasos:

1. **Worktree**: `node scripts/setup-worktree.mjs inbox-<slug-corto> feat` (slug max 20 chars, kebab).
2. **Dependencias**: `cd .claude/worktrees/inbox-<slug> && npm ci --no-audit --no-fund`. Un junction a `node_modules` del repo principal deja pasar tsc y vitest, pero el build de Turbopack (en `npm run verify` y en el pre-push) falla con «Could not find the Next.js package».
3. **Diagnóstico**: leer los archivos probables, identificar causa raíz. Si la causa raíz no es clara en 5 min de búsqueda → marcar el reporte como `status='triaged'` con notas y saltar.
4. **Reproducir con test** (si la zona tiene tests): agregar test que reproduce el bug ANTES del fix. Si la zona NO tiene tests → fix directo + agregar test post-fix.
5. **Fix mínimo**: 1-N archivos. NO refactorizar más allá del bug.
6. **Verificaciones** desde el worktree:
   - `npx tsc --noEmit` (0 errores)
   - `npx vitest run <test-zone>` (si aplica)
   - `npm run build` (success)
   - `npx next lint --dir src` (sin warnings nuevos en archivos tocados)
7. **graphify**: `cd <repo-principal> && graphify update .`
8. **Commit + push + PR**:
   - `git add -A` (no incluir .env.local — está en .gitignore)
   - `git commit -m "fix(inbox-<slug>): <descripción>"`
   - `git push -u origin feat/inbox-<slug>-claude`
   - `gh pr create --base main --head feat/inbox-<slug>-claude --title "..." --body "..."`
9. **Merge con CI verde** (regla única en `scripts/ceo-prompts/merge-rule.md`): `gh pr checks <N> --watch --fail-fast --required` y recién ahí `gh pr merge <N> --merge`. **Nunca `--admin`**: se salta los checks obligatorios y el 25-sep-2026 rompió 4 deploys de prod. Si un check falla, se arregla en la rama; si no se puede, el PR queda abierto y se reporta.
10. **Esperar la promoción y el deploy:** mergear a `main` no publica nada y Claude no promueve: `npm run promover` lo corren solo Max o Juanjo. Deja el reporte esperando (sigue `en_progreso`; el PASO 0 de una corrida posterior a la promoción lo retoma, y `scripts/inbox-bootstrap.mjs` lo avisa al iniciar sesión), pídeles la promoción en el resumen y, en la corrida del merge, salta 11 y 12 y sigue con 13:
    ```sql
    UPDATE inbox_reports
    SET categoria='<tipo>', rama_fix='feat/inbox-<slug>-claude', enlace_auditoria='<PR_URL>', notas='esperando promoción: <merge-sha>'
    WHERE id='<uuid>';
    ```
    Ya promovido (desde el PASO 0), poll Vercel hasta `readyState === 'READY'` del deploy con `target: production` del HEAD de `production` (`gh api 'repos/{owner}/{repo}/commits/production' --jq .sha`): Vercel construye solo ese, y ya contiene el merge-sha. No basta el SHA: ese commit también tiene el Preview del push a `main`, que queda READY antes. Si el poll vence sin READY: sin smoke, sigue esperando. Usar el patrón de `scripts/rotate-e2e-callback-secret.mjs` adaptado.
11. **SMOKE POST-DEPLOY** (mitigación crítica CERO FALLOS):
    - Si el bug era en endpoint API → curl al endpoint, esperar respuesta no-5xx con cuerpo coherente.
    - Si era en página → skill `browse` a la URL, verificar ausencia de `console.error` y que el elemento bug-fixed se vea correcto.
    - Si smoke falla → PR con `git revert -m 1 <merge-sha>`, merge con CI verde, pedirle a Max o Juanjo que promuevan + `UPDATE status='error', notas='post-deploy smoke failed: <detalle>'`.
12. **UPDATE BD**:
    ```sql
    UPDATE inbox_reports
    SET status='resuelto',
        rama_fix='feat/inbox-<slug>-claude',
        enlace_auditoria='<PR_URL>',
        procesado_en=now()
    WHERE id='<uuid>';
    ```
13. **Cleanup**:
    - Volver al repo principal: `cd <repo-principal>`.
    - `git pull origin main`.
    - `cmd //c "rmdir <worktree-path>\node_modules"` (remover junction).
    - `git worktree remove .claude/worktrees/inbox-<slug> --force`.
    - `git branch -D feat/inbox-<slug>-claude`.

### PASO 9 — Ejecutar visuales (pipeline 4 capas)

Para cada reporte `visual`:

1. **Constitution check**: leé `DESIGN.md` (sección relevante para la categoría del bug).
2. **Benchmarks**: si `docs/design-benchmarks/<categoria>/` existe y tiene screenshots, leé el README y los archivos.
3. **Variantes**: invocá skill `design-shotgun` para generar 3-4 alternativas con el contexto del bug.
4. **Evaluación objetiva** con el checklist visual canónico de `docs/claude/modelos.md` →
   "Pipeline de diseño" (uso en cancha, Nielsen, WCAG 2.2 AA, leyes de UX, estados
   completos, DESIGN.md, benchmark). No se duplica acá: esa es la fuente única.
   La evaluación la hace `revisor-fable` sobre los screenshots de las variantes, ya tomados
   (390px, claro/oscuro) y pasados con `--imagenes` al expediente; el modelo que generó las
   variantes no las juzga y Fable no saca screenshots.
   Si aún no hay commit, el expediente sale solo con intención + screenshots (`--imagenes`).
   Esta evaluación de variantes es la ÚNICA excepción a "una revisión Fable por PR".
5. Si **UNA variante** gana en TODOS los criterios → avanzá con ella sin preguntar.
6. Si **2+ empatadas** → `AskUserQuestion` con preview de las 2 finalistas. Esperá 1 click del user.
7. Skill `frontend-design` implementa la elegida.
8. `revisor-fable` sobre lo implementado: UNA revisión que junta código + screenshots (expediente con
   `--imagenes`). APROBADO / CAMBIOS; con CAMBIOS se corrige y la 2ª vuelta es un revisor NUEVO con
   `--desde <sha>` (solo el delta). Después skill `design-review` (visual QA + fix iterativo).
9. **Decision log**: copia `docs/design-decisions/_template.md` a `docs/design-decisions/<YYYY-MM-DD>-<slug>.md` y llénalo (problema, variantes consideradas, elegida, razón). Va en el mismo commit que el cambio visual.
10. Continúa con el sub-flujo técnico desde PASO 8.6 (verificaciones → commit → PR → merge → 8.10, esperando promoción → 8.13).
11. BD igual que en técnico: queda esperando promoción (8.10) y lo cierra el PASO 0.

### PASO 10 — Decisiones de producto pendientes

Para cada reporte `producto` o `ambiguo` no resuelto:

```sql
UPDATE inbox_reports
SET status='triaged',
    categoria=<tipo>,
    notas=<razon-del-triage>
WHERE id='<uuid>';
```

Listalos en el resumen final como decisiones esperando input del user.

### PASO 11 — Resumen final

Imprimí en español:

```
═══════════════════════════════════════
RESUMEN /inbox
═══════════════════════════════════════
✓ Técnicos cerrados: N
  - PR #X: <descripción>
  - PR #Y: <descripción>

✓ Visuales cerrados: M
  - PR #A: <descripción>

⏳ Esperando promoción (Max o Juanjo: npm run promover): P
  - PR #Z: <merge-sha> — <descripción>

⏳ Promovidos con smoke pendiente (evento en vivo; los cierra una corrida sin evento): Q
  - PR #Y: <descripción>

🧭 Lecciones de método sin aplicar: L
  - <id-ficha>: <lección> → <cómo la aplicarías>

📎 Referencias a /rrss: R (PR #F)
  - <id-ficha>: <formato> — <una línea>
  Referencias que no se pudieron bajar (se reintentan): <uuid>: <motivo>

⚠ Decisiones pendientes (esperan tu input): K
  - <reporte>: <razón>

❌ Smoke fallido, revert esperando promoción (Max o Juanjo: npm run promover): E
  - PR #R: <revert-sha> — <reporte>: <razón>

Costo estimado de la corrida: ~$X USD
═══════════════════════════════════════
```

Después: `rm -rf .claude/inbox-cache/*` para limpiar fotos descargadas.

---

## Rama de reapertura: `/inbox reopen <uuid>`

```bash
node --env-file=.env.local -e "
const { createClient } = require('@supabase/supabase-js');
(async () => {
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { error } = await s.from('inbox_reports').update({
    status: 'nuevo',
    rama_fix: null,
    enlace_auditoria: null,
    procesado_en: null,
    notas: '[reopened ' + new Date().toISOString().slice(0,10) + ']'
  }).eq('id', '<uuid-del-arg>');
  if (error) { console.error(error.message); process.exit(1); }
  console.log('reabierto');
})();
"
```

Respondé: `✓ Reabierto. Aparecerá en próximo bootstrap (después de cache TTL 5 min) o invocá /inbox para procesar ahora.`

Borrar también el cache local para que aparezca inmediatamente: `rm -f .claude/inbox-pending.json`.
