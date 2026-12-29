import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'
import { createRequire } from 'node:module'

// `server-only` NO se resuelve con una ruta fija a `./node_modules`: en un
// worktree (que no tiene node_modules propio y resuelve contra el repo padre)
// esa ruta no existe y los 6 tests que importan código de servidor fallaban con
// "Failed to resolve import server-only" sin tocar nada. Se resuelve como lo
// haría Node, subiendo por el árbol. El `exports` del paquete solo publica ".",
// así que se pide el paquete y se arma `empty.js` desde su directorio.
const SERVER_ONLY_VACIO = path.join(
  path.dirname(createRequire(import.meta.url).resolve('server-only')),
  'empty.js',
)

// Tests que lanzan decenas de procesos reales (git, node). En la suite paralela compiten con ~1.400 archivos y se
// vuelven 14 veces más lentos: night.test.mjs tarda 8 s solo y pasó los 120 s en el pre-push (bloqueó 4 pushes el
// 28 y 29-dic-2026). Van en su propio proyecto, que corre DESPUÉS de `unit` y de a un archivo.
const TESTS_CON_PROCESOS = ['scripts/ceo/__tests__/night.test.mjs']

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    // vmThreads solo es necesario en dev local Windows/OneDrive (paths con
    // espacios). En CI Linux, forks (default vitest 4) es más estable y
    // rápido. El repo ya no está en OneDrive; en Windows se mantiene.
    pool: process.env.CI ? 'forks' : 'vmThreads',
    testTimeout: 30000,
    hookTimeout: 60000,
    // .claude guarda copias del repo (worktrees, builds de agentes): sus tests no son los de este árbol.
    exclude: ['**/node_modules/**', '**/e2e/**', '**/.claude/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          exclude: ['src/__tests__/integration/**', 'src/__tests__/prod/**', ...TESTS_CON_PROCESOS],
          setupFiles: ['src/__tests__/setup/offline-env.ts'],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: 'procesos',
          include: TESTS_CON_PROCESOS,
          setupFiles: ['src/__tests__/setup/offline-env.ts'],
          sequence: { groupOrder: 1 },
          fileParallelism: false,
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/__tests__/integration/**/*.test.{ts,mjs}'],
          setupFiles: ['src/__tests__/setup/test-db-guard.ts'],
        },
      },
      // Solo con VITEST_PROD=1, que definen prod-canarios.yml y migraciones-prod.yml: nada local toca prod.
      ...(process.env.VITEST_PROD === '1'
        ? [
            {
              extends: true as const,
              test: {
                name: 'prod',
                include: ['src/__tests__/prod/**/*.test.ts'],
              },
            },
          ]
        : []),
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.d.ts',
        'src/__tests__/**',
        'src/tests/**',
        'src/scripts/**',
        'src/types/**',
      ],
      // Historial de baselines:
      //   2026-04-23: 27.62% / 21.83% / 25.78% / 27.07% (statements/branches/funcs/lines)
      //   2026-05-24: 16.94% / 12.79% / 12.97% / 16.90% — bajó por ~390 commits con
      //     features nuevas sin tests proporcionales. Confirmado vía coverage local.
      // Thresholds 1 punto debajo del real actual (regla "no puede bajar"). Se
      // suben conforme se agreguen tests al refactorizar archivos "sucios"
      // (ver docs/claude/regla-el-que-toca-ordena.md + docs/REORDENAMIENTO_TRACKING.md).
      // Nota: el gate solo se enforza cuando se corre `npx vitest --coverage`.
      // El CI actual NO corre coverage (`npm run test -- --run` sin flag) —
      // activarlo en CI es item de la "limpieza inicial" (ola 1 del plan).
      thresholds: {
        statements: 16,
        branches: 12,
        functions: 12,
        lines: 16,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      // Los tests corren código de servidor: `server-only` resuelve a su marcador
      // vacío (lo mismo que hace Next con la condición react-server).
      'server-only': SERVER_ONLY_VACIO,
    },
  },
})
