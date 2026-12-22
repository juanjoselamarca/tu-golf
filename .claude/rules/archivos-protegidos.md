---
paths:
  - "src/components/Navbar.tsx"
  - "src/app/layout.tsx"
  - "src/proxy.ts"
  - "src/lib/supabase.ts"
---

# Estás leyendo un archivo PROTEGIDO (su refactor tumbó prod el 25-mar-2026)

Antes de editarlo: explicar a Juanjo qué y por qué → cambio MÍNIMO, sin refactor («el que toca, ordena» no aplica
acá) → `npm run test` y `npm run build` → commit individual → revisión `revisor-fable` → merge → Max o Juanjo
promueven y Juanjo confirma prod.

En Navbar están prohibidos: `onAuthStateChange(async ...)`, `async function` dentro de un `useEffect` de auth y
cualquier `await` que bloquee el render inicial. Detalle: `docs/claude/proteccion-anti-caida.md`.
