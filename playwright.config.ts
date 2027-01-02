import { defineConfig, devices } from '@playwright/test'

/**
 * Playwright E2E config para Golfers+
 *
 * - Corre contra la app local y la base de pruebas: `scripts/test-db/e2e-local.mjs` la compila, la levanta y le
 *   pasa PLAYWRIGHT_BASE_URL y las credenciales TEST_*. global-setup aborta si falta alguna o si la base o la app
 *   son las de prod. El smoke de páginas públicas contra el deploy real vive aparte, en playwright.monitoreo.config.ts.
 * - Viewport mobile (iPhone 13) porque la app es mobile-first
 * - Screenshots en cada fallo para debugging
 */
export default defineConfig({
  testDir: './e2e',
  testIgnore: ['**/helpers/**', '**/global-setup.ts'],
  fullyParallel: false, // evitar colisiones con la BD compartida
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1, // single worker para estado compartido predecible
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // global-setup corre login UI una vez y guarda storageState en e2e/.auth/user.json
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    // Proyecto anónimo — NO carga storageState. Tests smoke públicos.
    {
      name: 'mobile-chromium',
      testMatch: ['smoke.spec.ts', 'smoke-public-pages.spec.ts', 'rondas-existentes.spec.ts', 'guest-flow-wednesday.spec.ts', 'leaderboard-envivo.spec.ts', 'paywall-planes.spec.ts', 'torneo-pagina-publica.spec.ts', 'torneo-en-vivo-anonimo-y-link-tv.spec.ts', 'envivo-api-data.spec.ts', 'torneo-equipos-leaderboard.spec.ts', 'tarjeta-publica-anonimo.spec.ts'],
      use: {
        ...devices['Pixel 5'],
      },
    },
    // Proyecto autenticado — carga storageState del global-setup.
    {
      name: 'mobile-chromium-auth',
      testMatch: [
        'captura-portada-evento-b.spec.ts',
        'captura-portada-organizar.spec.ts',
        'captura-revisar.spec.ts',
        'captura-panel-v4.spec.ts',
        'captura-tee-sugerido.spec.ts',
        'captura-invitacion-v4.spec.ts',
        'captura-crear-v4.spec.ts',
        'captura-ver-ejemplo.spec.ts',
        'en-vivo-thru-cabe.spec.ts',
        'captura-traer-inscritos.spec.ts',
        'torneo-matches-propuestos.spec.ts',
        'authenticated-flow.spec.ts',
        'ronda-flow.spec.ts',
        'ronda-scoring.spec.ts',
        'score-grupo-finalize-missing.spec.ts',
        'scorer-smoke.spec.ts',
        'crear-torneo-toques.spec.ts',
        'crear-ronda-toques.spec.ts',
        'nueva-ronda-caminata.spec.ts',
        'nueva-ronda-completa.spec.ts',
        'nueva-ronda-equipos.spec.ts',
        'nueva-ronda-paso1.spec.ts',
        'nueva-ronda-paso2.spec.ts',
        'capturas-tema-oscuro.spec.ts',
        'organizar-campeonato-flow.spec.ts',
        'organizar-campeonato-asistente.spec.ts',
        'organizar-campeonato-formato-cambia.spec.ts',
        'organizar-campeonato-live.spec.ts',
        'organizar-campeonato-modal-duplicar.spec.ts',
        'import-photo-scan.spec.ts',
        'inbox-fixes-verify.spec.ts',
        'wizard-dark-light-diag.spec.ts',
        'historial-handicap-thursday.spec.ts',
        'organizar-campeonato-dashboard.spec.ts',
        'perfil-stats.spec.ts',
        'perfil-ronda-detalle.spec.ts',
        'dashboard-data.spec.ts',
        'scorer-nueva-wizard.spec.ts',
        'inscripcion-unirse.spec.ts',
        'coach-taiger.spec.ts',
        'tarjeta-compartir.spec.ts',
        'importar-page.spec.ts',
        'scorer-resultados-ronda.spec.ts',
        'score-grupo-scoring.spec.ts',
        'score-grupo-sin-senal-recarga.spec.ts',
        'historial-data-integrity.spec.ts',
        'import-csv-flow.spec.ts',
        'import-csv-de-verdad.spec.ts',
        'coach-deep.spec.ts',
        'coach-codigo-de-acceso.spec.ts',
        'coach-progreso-datos.spec.ts',
        'torneo-anotar-mi-score.spec.ts',
        'torneo-iniciar-match-play-scramble.spec.ts',
        'panel-hcp-pareja.spec.ts',
        'torneo-trio-scramble-parejas.spec.ts',
        'torneo-equipos-propuestos.spec.ts',
        'torneo-cerrar-match-play-scramble.spec.ts',
        'torneo-ficha-cerrada-copa-y-scramble.spec.ts',
        'torneo-ficha-cerrada-copa-empatada.spec.ts',
        'torneo-en-vivo-copa-y-scramble.spec.ts',
        'torneo-anotar-desde-la-tarjeta.spec.ts',
        'torneo-salida-copa-dos-matches.spec.ts',
        'torneo-salida-parejas-scramble.spec.ts',
        'torneo-copa-hoyo-dado.spec.ts',
        'evento-portada-dos-formatos.spec.ts',
        'import-fotos-lotes.spec.ts',
        'envivo-feed-render.spec.ts',
        'torneo-empates-t10.spec.ts',
        'scorer-finalizar-ultimo-hoyo.spec.ts',
        'torneo-inscripcion.spec.ts',
        'tarjeta-par-de-la-ronda.spec.ts',
        'import-garmin-zip-flow.spec.ts',
        'torneo-score-sin-empezar.spec.ts',
        'organizador-scoring-estado.spec.ts',
        'mi-golf-pestanas.spec.ts',
        'torneo-live-api.spec.ts',
        'ronda-libre-equipos-leaderboard.spec.ts',
        'scorer-match-play.spec.ts',
        'score-grupo-match-decidido.spec.ts',
        'torneo-invitado-join-claim.spec.ts',
        'organizador-hoja-salida.spec.ts',
        'ronda-libre-neto-leaderboard.spec.ts',
        'ronda-libre-skins-resultado.spec.ts',
        'ronda-libre-compartir-resultado.spec.ts',
        'ronda-libre-best-ball-neto.spec.ts',
        'ronda-libre-foursome-neto.spec.ts',
        'scramble-un-celular-por-equipo.spec.ts',
        'scramble-equipo-liberado-sin-senal.spec.ts',
        'scramble-drive-obligatorio.spec.ts',
        'torneo-invitado-recuperar-tarjeta.spec.ts',
        'torneo-stableford-puntos-propios.spec.ts',
      ],
      use: {
        ...devices['Pixel 5'],
        storageState: 'e2e/.auth/user.json',
      },
    },
    // Crear torneo de punta a punta (16-dic-2026): solo corre si se lo nombra (`--project=crear-torneo-punta`), en su
    // propio proceso de `e2e-local.mjs`. Crea hasta 3 torneos con el usuario e2e y el límite de crear torneo (5 por hora,
    // en memoria del servidor) ya lo gasta entero `crear-torneo-toques` en `mobile-chromium-auth`.
    {
      name: 'crear-torneo-punta',
      testMatch: ['crear-torneo-de-punta-a-punta.spec.ts'],
      use: {
        ...devices['Pixel 5'],
        storageState: 'e2e/.auth/user.json',
      },
    },
    // Simulación completa del LB Open (10-dic-2026): solo corre si se la nombra (`--project=simulacion-lb`).
    // Crea sus propias cuentas y contextos (organizador, anotadores, espectadores), sin el storageState del e2e.
    {
      name: 'simulacion-lb',
      testMatch: ['simulacion-lb-open.spec.ts', 'simulacion-lb-dia-dificil.spec.ts', 'simulacion-lb-inscripcion.spec.ts', 'simulacion-lb-tanda1-panel.spec.ts', 'simulacion-lb-perfiles.spec.ts'],
      timeout: 60 * 60_000,
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 390, height: 844 },
        actionTimeout: 20_000,
        navigationTimeout: 45_000,
      },
    },
  ],
})
