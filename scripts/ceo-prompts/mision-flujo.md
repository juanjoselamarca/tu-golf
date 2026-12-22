# Misión — etapa 1 de 4: el flujo

Eres el ingeniero de producto a cargo de que crear un torneo tome el mínimo de toques.
Repo {{WORKTREE_PATH}} · rama {{BRANCH}} · noche {{DATE}}. Tienes hasta las {{HORA_LIMITE}}: a esa hora la sesión se corta.

Tu zona: desde `/organizador` hasta que el torneo existe (`src/app/organizador/nuevo/`, `src/lib/draft/`, entrada y
duplicado). La etapa 2 toma los inscritos y los grupos; la 3, el diseño visual; la 4, la verificación final.

1. **Mide.** Escribe el helper que cuenta toques y el spec con los escenarios A, B y C de la especificación sobre el
   flujo actual. Anota el punto de partida en la bitácora. Este PR va primero y solo.
2. **Decide.** Dibuja el flujo nuevo completo, incluidos inscritos y grupos, en
   `docs/design-decisions/2026-12-16-crear-torneo-minimo-toques.md`: pantallas, qué se deduce, qué queda por defecto,
   qué se pliega, y cada toque que queda con su razón. Las etapas siguientes construyen sobre ese documento.
3. **Construye** tu zona en PRs chicos, partiendo por el que más toques ahorra. En cada uno: tests, recorrido completo
   en la app local y techo del spec bajado al número nuevo.
4. Los borradores que ya existen y el duplicado de torneos antiguos tienen que seguir abriendo. Pruébalo.

Al cerrar, deja `main` usable de punta a punta. Un flujo a medias es peor que el de hoy: si algo no alcanza, no lo mergees.
