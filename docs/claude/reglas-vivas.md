# Reglas vivas — cómo se mantienen las reglas del proyecto

Última revisión: 2026-12-22

El problema que resuelve: había muchas reglas repetidas, algunas vencidas y pocas que se comprobaran solas. Una regla
que se carga siempre cuesta en cada paso, y dos que se contradicen hacen que se cumpla cualquiera.

## Antes de agregar una regla

1. **¿Ya existe?** Se edita la que hay. No se crea una segunda memoria del mismo tema.
2. **¿Se puede comprobar sola?** Test, hook o chequeo del CI antes que un texto. Si Juanjo corrige lo mismo dos veces,
   el texto no bastó: se automatiza.
3. **¿Vence?** Si nace de un evento o sprint, lleva la fecha o condición en que se elimina.
4. **¿Dónde va?** De arriba hacia abajo, el primero que sirva:

| Lugar | Cuándo se carga | Qué va ahí |
|---|---|---|
| Test, hook o CI | Se ejecuta | Todo lo que una máquina puede comprobar |
| `.claude/rules/` con `paths` | Al leer un archivo de esa ruta | Reglas de una zona del código |
| `docs/claude/` | Cuando `CLAUDE.md` lo manda leer | Detalle, incidentes, procedimientos |
| Memoria | Cuando el índice calza con la tarea | Gustos y decisiones de Juanjo, gotchas |
| `CLAUDE.md` | Siempre, en cada paso | Solo lo que cambia la conducta en casi toda tarea |

Una regla por ruta no se carga si el archivo se cambia con `sed` u otro comando sin leerlo. Por eso la prohibición
central de los archivos protegidos sigue también en `CLAUDE.md`.

## Revisión mensual

`node scripts/salud-reglas.mjs` detecta rutas citadas que no existen, versiones de modelo escritas a mano, memorias sin
índice, enlaces rotos, archivos sobre su tope y la revisión vencida. Corre abreviado al abrir cada sesión (callado si
todo está bien) y la parte del repo es un test. En la revisión, además:

1. `node scripts/uso-modelos.mjs`: qué meta no se cumple y por qué.
2. Reglas vencidas o contradichas por una decisión posterior: se archivan en `archivo/` de la memoria, no se borran.
3. Novedades: changelog de Claude Code y página de precios. Se adopta solo lo que resuelve un problema medido.
4. Actualizar la fecha de arriba.

## Registro

- **2026-12-22.** 19 memorias repetidas pasaron a 4 (autonomía, criterio, diagnóstico, preguntas). Pendientes de la
  próxima sesión: de 41 KB a una lista corta. El medidor de consumo cobraba la relectura de Fable a 4-5 veces su
  precio real y sumaba otros proyectos: corregido. Adoptado: reglas por ruta y agentes que arrancan sin `CLAUDE.md`.
