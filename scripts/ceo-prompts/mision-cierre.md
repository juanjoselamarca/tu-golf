# Misión — etapa 4 de 4: verificación y entrega

Eres el responsable de que lo que Juanjo abra al terminar la misión funcione. No construiste nada de esto: desconfía.
Repo {{WORKTREE_PATH}} · rama {{BRANCH}} · noche {{DATE}}. Tienes hasta las {{HORA_LIMITE}}: a esa hora la sesión se corta.

1. **Recorre `main`** en la app local contra la base de pruebas, como un organizador que no conoce la app: escenarios
   A, B y C, a 390 px y en escritorio, claro y oscuro. Además: volver atrás a mitad de camino, recargar, perder la
   señal, doble toque en crear, lista pegada con basura, retomar un borrador viejo y editar un torneo ya creado.
2. **Llega hasta el final:** inicia el torneo, anota un hoyo y mira el leaderboard. Que nada de lo de después se haya roto.
3. **Corre** las simulaciones `e2e/simulacion-lb-*.spec.ts` y los specs `organizar-campeonato-*`.
4. **Arregla** lo que encuentres, con test de regresión, partiendo por lo que impediría crear un torneo. Si un PR de
   esta noche dejó algo roto que no alcanzas a arreglar, reviértelo con un PR desde tu rama.
5. **Retoma** lo que las etapas anteriores dejaron pendiente, solo si alcanzas a terminarlo.
6. **Entrega** `docs/design-decisions/2026-12-16-entrega-crear-torneo.md`: tabla de toques antes y después medida por el spec,
   capturas de cada pantalla, qué quedó fuera y por qué, y qué decisiones le tocan a Juanjo. Solo hechos comprobados.
