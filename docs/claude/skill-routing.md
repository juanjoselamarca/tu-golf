# SKILL ROUTING — invocar el skill correcto antes de responder

> Detalle movido desde `CLAUDE.md` el 02-oct-2026 (texto original, sin cambios). CLAUDE.md conserva la regla resumida y apunta acá.
>
> **02-oct-2026 (modelos v2):** la revisión pre-merge es `revisor-fable` con expediente (`node scripts/expediente-review.mjs`, ver `docs/claude/modelos.md` → Reglas 1-4). Donde este texto dice `superpowers:code-reviewer` o `model: "fable"`, léase eso.

Cuando el pedido del usuario matchea un skill instalado, INVOCARLO con el tool `Skill` como primera acción. No responder directo, no usar otros tools primero.

### DEFAULTS AUTOMÁTICOS (Claude invoca sin pedir permiso)

Estos defaults se aplican SIEMPRE que el contexto matchee, sin que Juanjo deba mencionarlos. Razón: nuestro cuello de botella histórico es diseño con muchas iteraciones (ej. coach-home con 24 commits en v3) y flujo secuencial lento. Reversibles — si rinden mal en la práctica, se bajan.

1. **Cualquier cambio visual/UI sustancial** → arrancar SIEMPRE con `design-shotgun` (genera 3-4 variantes en paralelo) antes de iterar sobre una sola opción. Después `frontend-design` para implementar la elegida, después `design-review` para QA visual con before/after. Aplica a: rediseños de páginas, nuevos componentes, refactors de layout. NO aplica a: tweaks menores (color puntual, spacing, copy).

2. **2+ tareas independientes en la misma sesión** → disparar `dispatching-parallel-agents` con worktrees separados (skill `superpowers:using-git-worktrees`). Aplica a: bug + refactor sin overlap, frontend + backend sin overlap, exploración + implementación en módulos distintos. Branches: `feat/<scope>-<who>` por agente (ver memoria `feedback_branch_por_agente_paralelo.md`).

3. **Feature/UI nueva desde cero** → `brainstorming` (superpowers) → `design-shotgun` → `plan-eng-review` → implementación → `design-review`. No saltearse pasos para "ir más rápido"; cada uno reduce iteraciones aguas abajo.

4. **Plan de implementación complejo aprobado** → `executing-plans` (superpowers) con agentes `ingeniero` en fases, no ejecución secuencial manual.

5. **Juanjo no recuerda qué skill usar** → indicarle que pregunte en lenguaje natural ("¿hay alguna skill para X?") y usar `find-skills` (Vercel Labs) si está instalado. Si no, recomendar desde la tabla de routing abajo.

6. **Antes de mergear** → `revisor-fable` con expediente, según `docs/claude/modelos.md` (qué se revisa, con qué modelo,
   checklist y excepciones). Ya no se usa `superpowers:code-reviewer`.

### Routing por frase del usuario:

- "torneo real próximo", "antes del torneo" → `/pre-torneo`
- "consulta al consejo", decisión grande de producto/marketing/negocio antes de preguntarle a Juanjo → `/consejo`
- "esta pantalla es enredada", "espanta usuarios", "qué le sacamos a X", simplificar un flujo → `/consejo` en modo pantalla
  (decide qué sacar; las variantes después van a `design-shotgun`)
- "ship", "push", "PR" → protocolo del repo: `/pre-push` + PR propio (nunca la skill `gstack-ship`: sube VERSION/CHANGELOG que este repo no tiene y empuja a main). `/ship` es el comando de Claude Code: solo lo inicia Juanjo tecleándolo (abre el PR, lo revisa y lo vigila; no mergea).
- "bug", "error", "no funciona", "500" → skill `investigate` (gstack)
- "QA", "probar la app", "encontrar bugs" → skill `qa` (gstack)
- "review", "check my diff" → skill `review` (gstack)
- "update docs después de shippear" → skill `document-release` (gstack)
- "retro semanal", "qué shippeamos" → skill `retro` (gstack)
- "design system", "brand" → skill `design-consultation` (gstack)
- "audit visual", "design polish" → skill `design-review` (gstack)
- "review arquitectura del plan" → skill `plan-eng-review` (gstack)
- "checkpoint", "save progress" → skill `checkpoint` (gstack)
- "health check", "code quality" → skill `health` (gstack) o `/health` custom
- "tengo una idea de feature", "vale la pena construir X" → skill `office-hours` (gstack)
- Feature/component/UI nueva → skill `brainstorming` (superpowers) o `frontend-design`
- Bug systemático que requiere root cause → skill `systematic-debugging` (superpowers)

Cheat sheet completa para Juanjo en `COMANDOS.md`. Recomendaciones de skills sub-utilizadas en `docs/SKILLS_RECOMENDADAS.md`.
