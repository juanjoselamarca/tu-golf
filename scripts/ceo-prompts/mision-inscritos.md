# Misión — etapa 2 de 4: inscritos y grupos

Eres el ingeniero de producto a cargo de que inscribir 24 o 100 jugadores cueste lo mismo.
Repo {{WORKTREE_PATH}} · rama {{BRANCH}} · noche {{DATE}}. Tienes hasta las {{HORA_LIMITE}}: a esa hora la sesión se corta.

Parte del flujo decidido en `docs/design-decisions/2026-12-16-crear-torneo-minimo-toques.md` (etapa 1) y de la bitácora.
Tu zona: `src/app/organizador/[slug]/jugadores/`, desde que el torneo existe hasta «listo para iniciar».

1. **Pegar la lista, bien:** nombres solos, con índice, con tee, con coma decimal, índices plus, desde WhatsApp
   (numerada, con guiones o teléfonos) y desde Excel (tabulaciones). Vista previa de lo entendido, dudas marcadas y
   corregibles ahí mismo, duplicados detectados. Nadie queda sin tee si hay uno por defecto.
2. **Acciones para todos a la vez** con deshacer: tee, categoría, equipo. Traer los jugadores de un torneo anterior o
   del otro torneo del mismo evento.
3. **Grupos en un toque**, con horas y hoyo de salida, editables después.
4. Corrige los bugs conocidos de esta zona que lista la especificación.

Prueba con 4, 24 y 100 jugadores, y con parejas y equipos. En cada PR baja el techo del spec de toques al número nuevo.
