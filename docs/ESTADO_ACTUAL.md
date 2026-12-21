# TU GOLF — ESTADO ACTUAL

> Auto-generado: 2026-12-19 | Commit: `a6f8a4e`

## Último deploy

- **Commit:** `a6f8a4e` — docs(crear-torneo-v4): entrega con pantallas junto a sus mockups, toques antes y después y lo que quedó fuera; B 27 justificado en el documento de toques
- **Fecha:** 2026-12-19
- **Branch:** chore/cierre-v4-claude (4378 commits total)
- **URL:** https://golfersplus.vercel.app

## Páginas en producción (61 páginas)

- `/admin/analytics`
- `/admin/cerebro/fuentes`
- `/admin/cerebro/pesos`
- `/admin/costos`
- `/admin/e2e`
- `/admin/finanzas`
- `/admin/golf-ops`
- `/admin`
- `/admin/sistema`
- `/admin/sistema/taiger/dashboard`
- `/admin/sistema/taiger/live`
- `/admin/sistema/taiger`
- `/admin/sistema/taiger/playground`
- `/admin/sistema/taiger/[userId]`
- `/admin/usuarios`
- `/admin/usuarios/[id]`
- `/auth/auth-code-error`
- `/auth/nueva-contrasena`
- `/coach`
- `/coach/progreso`
- `/coach/sesion/[id]`
- `/dashboard`
- `/demo`
- `/demo/taiger`
- `/en-vivo`
- `/evento/[slug]`
- `/importar`
- `/indices`
- `/leaderboard`
- `/login`
- `/organizador/evento/[slug]/foto`
- `/organizador/evento/[slug]`
- `/organizador/nuevo`
- `/organizador`
- `/organizador/[slug]/editar`
- `/organizador/[slug]/jugadores`
- `/organizador/[slug]`
- `/organizador/[slug]/salida`
- `/organizador/[slug]/scoring`
- `/perfil/historial`
- `/perfil/historial/[id]`
- `/perfil`
- `/perfil/stats`
- `/planes`
- `/privacidad`
- `/ranking`
- `/recuperar`
- `/reembolsos`
- `/regalo/[clave]`
- `/register`
- `/ronda-libre/nueva`
- `/ronda-libre/[codigo]`
- `/ronda-libre/[codigo]/score`
- `/ronda-libre/[codigo]/score-grupo`
- `/tarjeta/[id]`
- `/terminos`
- `/torneo/unirme`
- `/torneo/[slug]/en-vivo`
- `/torneo/[slug]`
- `/torneo/[slug]/score`
- `/torneo/[slug]/unirse`

## Documentación del proyecto

| Archivo | Contenido |
|---------|-----------|
| [SPRINT_LOG.md](./SPRINT_LOG.md) | Historial de sprints |
| [ROADMAP_COMPLETO.md](./ROADMAP_COMPLETO.md) | Sprints 9C→14 |
| [ARQUITECTURA.md](./ARQUITECTURA.md) | Schema BD + stack |
| [TAIGER_SYSTEM_PROMPT.md](./TAIGER_SYSTEM_PROMPT.md) | Coach IA |
| [GWI_MODELO.md](./GWI_MODELO.md) | Probabilidades de ganar |
| [SQL_PENDIENTE.md](./SQL_PENDIENTE.md) | SQL a ejecutar |

## Sprint Log reciente

# SPRINT LOG — TU GOLF

> Agregar nueva entrada AL INICIO después de cada sprint

---

## 2026-12-19 · Crear y preparar un torneo v4: rediseño cerrado (PR #1161 a #1198)

**Problema.** Juanjo no veía al crear un torneo lo que había aprobado: el flujo vivía en una sola página larga, el panel
no decía qué faltaba para iniciar con la misma regla que el servidor, y editar era otra pantalla con otras piezas. El
17-dic aprobó 13 mockups (`docs/design-decisions/2026-12-17-crear-torneo-v4.md`) con la orden de respetarlos tal cual.

**Solución.**
- Crear en 3 pasos (Lo básico, Cancha, Cómo se juega) con primera salida (`first_tee_time`) y variantes por formato;
  «Ver ejemplo» renderiza el leaderboard real con datos de ejemplo y un test de igualdad lo ata a la página pública.
- Panel v4 y Revisar desde una sola fuente (`para-jugar.ts` ← `listaDeChequeoDeInicio` ← `motivoParaNoIniciar`): lo que
  el panel marca como falta es exactamente lo que impide iniciar. Sin tee en neto WHS bloquea; en gross solo avisa.
- Cancha con varios recorridos (Antigua / Nueva / Combinar), tee sugerido por equipo con borde punteado, matches y
  equipos propuestos (lo mostrado es lo escrito), trío en Scramble de parejas, invitación pública v4.
- Editar usa los 3 pasos como pestañas; un cambio que afecta a los inscritos abre la hoja de cambios con «Avisar a los N».
- Puntos Stableford propios de punta a punta, y el board Stableford clasifica por puntos (antes, por golpes).
- Orden: `JugadoresPanel.tsx` partido por pestaña, `CourseSelector.tsx` de 971 a 224 LOC.
- Toques: A 11 · B 27 (+1 por «Traer» plegado, decisión de Juanjo) · C 6.
- Revisión `revisor-fable` en cada PR con pantalla o zona crítica (APROBADO antes de cada merge).


---

*Generado automáticamente por scripts/update-docs.js*
*Para actualizar: node scripts/update-docs.js*
