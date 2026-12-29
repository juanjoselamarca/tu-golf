/**
 * Tests que lanzan procesos reales (git, node) con node:child_process. En la suite paralela compiten con ~1.400
 * archivos y se vuelven más de 10 veces más lentos hasta vencer su timeout: night.test.mjs tarda 8 s solo y pasó los
 * 120 s en el pre-push (bloqueó 4 pushes el 28 y 29-dic-2026). vitest.config.mts los corre en el proyecto «procesos»,
 * después de «unit» y de a un archivo. tests-con-procesos.test.mjs falla si aparece uno nuevo que no está aquí.
 */
export const TESTS_CON_PROCESOS = [
  'scripts/ceo/__tests__/aviso-sesion.test.mjs',
  'scripts/ceo/__tests__/night.test.mjs',
  'scripts/lib/migraciones-tocadas.test.mjs',
  'scripts/promover-a-produccion.test.mjs',
]
