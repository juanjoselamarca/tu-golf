/**
 * TESTS CANARIO — Estabilidad de la app
 *
 * Creados post-incidente 25 Mar 2026.
 * Detectan los patrones exactos que causaron la caída:
 * - Navbar con auth que bloquea render
 * - Componentes compartidos con loops infinitos
 * - Imports rotos en páginas críticas
 *
 * Si alguno de estos tests falla, NO se puede pushear.
 */
import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { footerVisible } from '../components/GlobalFooter'
import { NAV_THEME_DARK, NAV_THEME_LIGHT } from '../components/nav/nav-theme'
import { PAGE_BG } from '../components/ThemeMetaColor'
import { SCORER_THEME } from '../components/ronda/scorer-theme'

const SRC = path.resolve(__dirname, '..')

// Helper: leer archivo y retornar contenido
function readFile(relativePath: string): string {
  const fullPath = path.join(SRC, relativePath)
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Archivo crítico no existe: ${relativePath}`)
  }
  // En Windows git hace checkout con CRLF (core.autocrlf): los canarios comparan contra '\n'.
  return fs.readFileSync(fullPath, 'utf-8').replace(/\r\n/g, '\n')
}

// Todos los archivos bajo src/, con rutas relativas en formato posix ('app/x.tsx'), también en Windows.
function listSrcFiles(): string[] {
  return (fs.readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.split(path.sep).join('/'))
}

describe('Canario: Archivos críticos existen', () => {
  const criticalFiles = [
    'components/Navbar.tsx',
    'app/perfil/page.tsx',
    'app/perfil/historial/page.tsx',
    'app/perfil/stats/page.tsx',
    'app/dashboard/page.tsx',
    'app/layout.tsx',
    'lib/supabase.ts',
    'proxy.ts',
  ]

  criticalFiles.forEach(file => {
    it(`${file} existe`, () => {
      const fullPath = path.join(SRC, file)
      expect(fs.existsSync(fullPath), `Archivo crítico falta: ${file}`).toBe(true)
    })
  })
})

describe('Canario: Auth no tiene patrones peligrosos', () => {
  // Auth migrada de Navbar a AuthContext (sept 2026) para evitar re-fetch en
  // cada navegación. Los canarios ahora verifican AuthContext — el espíritu es
  // el mismo: no async en onAuthStateChange, y cleanup del listener.
  it('no usa async en onAuthStateChange callback', () => {
    const authCtx = readFile('contexts/AuthContext.tsx')
    // El patrón "onAuthStateChange(async" causó la caída del 25-mar
    // El callback puede tener .then() internos pero NO debe ser async
    const hasAsyncCallback = /onAuthStateChange\(\s*async\s/.test(authCtx)
    expect(hasAsyncCallback,
      'PELIGRO: onAuthStateChange con callback async causó caída el 25-mar. Usar .then() en su lugar.'
    ).toBe(false)
  })

  it('no tiene await directo en useEffect de auth', () => {
    const authCtx = readFile('contexts/AuthContext.tsx')
    // Buscar patrón: useEffect con función async directa que llama await getUser
    // El patrón seguro es .then(), no async/await en el nivel superior del effect
    const lines = authCtx.split('\n')
    let inUseEffect = false
    let useEffectHasAsyncDef = false

    for (const line of lines) {
      if (line.includes('useEffect(')) inUseEffect = true
      if (inUseEffect && /async\s+function\s+\w+.*getUser|async.*=>\s*{[\s\S]*getUser/.test(line)) {
        useEffectHasAsyncDef = true
      }
      if (inUseEffect && line.trim() === '}, [])') inUseEffect = false
    }

    // Nota: async functions DENTRO del effect pueden ser seguras si se manejan bien,
    // pero en AuthContext (antes Navbar) causaron problemas. No usar async en el
    // callback top-level del effect.
    expect(useEffectHasAsyncDef,
      'PELIGRO: AuthContext con async function en useEffect de auth. Esto causó la caída del 25-mar.'
    ).toBe(false)
  })

  it('tiene cleanup de listener', () => {
    const authCtx = readFile('contexts/AuthContext.tsx')
    expect(authCtx).toContain('unsubscribe()')
  })

  it('Navbar no tiene auth directo (migrado a AuthContext)', () => {
    const navbar = readFile('components/Navbar.tsx')
    // Buscar llamadas reales, no menciones en comentarios
    const hasAuthCall = /\.onAuthStateChange\(/.test(navbar)
    const hasGetUser = /\.auth\.getUser\(/.test(navbar)
    expect(hasAuthCall, 'Navbar no debe llamar .onAuthStateChange() — auth vive en AuthContext').toBe(false)
    expect(hasGetUser, 'Navbar no debe llamar .auth.getUser() — auth vive en AuthContext').toBe(false)
  })
})

describe('Canario: Páginas client-side tienen timeout de seguridad o loading controlado', () => {
  it('perfil page es Server Component sin spinner client (datos server-side)', () => {
    // Post-refactor RSC (08-jun): /perfil pasó de 'use client' con loading state a
    // un Server Component que fetchea perfil + torneos + CPI server-side y pinta con
    // datos al instante. Ya NO hay spinner client (ese era el waterfall que se mató).
    // El canario blinda que la page NO reintroduzca fetching client-side: sin
    // 'use client', sin useEffect/useState, sin loading state. El render se delega a
    // PerfilView (client orchestrator) con los datos ya resueltos por props.
    const perfil = readFile('app/perfil/page.tsx')
    expect(perfil).not.toContain("'use client'")
    expect(perfil).not.toContain('useEffect')
    expect(perfil).not.toContain('setLoading')
    expect(perfil).toContain('PerfilView')
  })

  it('historial page es Server Component sin spinner client (datos server-side)', () => {
    // Post-refactor RSC (jul-2026, mismo patrón que /perfil y /perfil/stats):
    // page.tsx fetchea rondas + stats server-side y pinta con datos al instante.
    // Murió el waterfall hidratar → auth.getUser() → query rondas →
    // fetch('/api/historial/stats'). El canario blinda que la page NO
    // reintroduzca fetching client-side y que exista loading.tsx como fallback
    // de streaming (paridad perceptual con el spinner viejo).
    const historial = readFile('app/perfil/historial/page.tsx')
    expect(historial).not.toContain("'use client'")
    expect(historial).not.toContain('useEffect')
    expect(historial).not.toContain('setLoading')
    expect(historial).toContain('HistorialView')
    const loading = readFile('app/perfil/historial/loading.tsx')
    expect(loading).toContain('LoadingScreen')
  })
})

describe('Canario: API routes tienen force-dynamic', () => {
  it('todas las API routes con supabase/server tienen force-dynamic', () => {
    const apiDir = path.join(SRC, 'app/api')
    const missingDynamic: string[] = []

    function scanDir(dir: string) {
      if (!fs.existsSync(dir)) return
      const entries = fs.readdirSync(dir, { withFileTypes: true })
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          scanDir(fullPath)
        } else if (entry.name === 'route.ts') {
          const content = fs.readFileSync(fullPath, 'utf-8')
          if (content.includes('supabase/server') && !content.includes('force-dynamic')) {
            missingDynamic.push(fullPath.replace(apiDir, 'api'))
          }
        }
      }
    }

    scanDir(apiDir)
    expect(missingDynamic,
      `Rutas API sin force-dynamic: ${missingDynamic.join(', ')}`
    ).toHaveLength(0)
  })
})

describe('Canario: Layout no importa componentes pesados que puedan bloquear', () => {
  it('layout.tsx tiene imports seguros', () => {
    const layout = readFile('app/layout.tsx')
    // Verificar que los imports del layout son componentes ligeros conocidos
    expect(layout).toContain('Navbar')
    // El layout NO debe importar componentes que hagan fetches pesados server-side
    expect(layout).not.toContain('getServerSideProps')
    expect(layout).not.toContain('fetch(')
  })

  it('keeps the iOS status bar opaque: under black-translucent iOS 27 blurs the top of the Navbar', () => {
    const layout = readFile('app/layout.tsx')
    expect(layout).toMatch(/statusBarStyle:\s*'default'/)
    expect(layout).not.toMatch(/apple-mobile-web-app-status-bar-style" content="(?!default")/)
  })

  it('paints the top nav with the page background, the color iOS gives the status bar of the installed app', () => {
    const css = readFile('app/globals.css')
    const pageBg = (theme: string) => css.match(new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{[^}]*?--bg:\\s*(#[0-9a-f]{6})`))?.[1]
    expect(PAGE_BG).toEqual({ light: pageBg('light'), dark: pageBg('dark') })
    expect(NAV_THEME_LIGHT.navBg).toBe(PAGE_BG.light)
    expect(NAV_THEME_DARK.navBg).toBe(PAGE_BG.dark)
  })

  it('starts the screens without the top nav with the page background, so they meet the status bar in one band', () => {
    expect(SCORER_THEME.headerBg).toBe('var(--bg)')
    expect(readFile('app/login/page.tsx')).toMatch(/minHeight:\s*'100vh',[^}]*background:\s*'var\(--bg\)'/)
    expect(readFile('app/register/page.tsx')).toMatch(/\bbg:\s*'var\(--bg\)'/)
    expect(readFile('app/planes/page.tsx')).toMatch(/const BG = 'var\(--bg\)'/)
    expect(readFile('app/torneo/[slug]/score/page.tsx')).toMatch(/background: 'var\(--bg\)'[^}]*position: 'sticky', top: 0/)
    const coachShell = readFile('app/coach/CoachShell.tsx')
    expect(coachShell).toMatch(/<header style=\{\{\s*background: 'var\(--bg\)'/)
    for (const forcedDark of [coachShell, readFile('app/coach/sesion/[id]/page.tsx')]) {
      expect(forcedDark).not.toContain('data-theme="dark"')
    }
  })

  it('keeps a sticky bar with a background on top of the scorers: without one iOS 27 blurs their header', () => {
    for (const header of [
      'app/ronda-libre/[codigo]/score-grupo/components/GrupoScorerHeader.tsx',
      'app/ronda-libre/[codigo]/score/components/ScorerHeader.tsx',
    ]) {
      expect(readFile(header), header).toMatch(/<header style=\{\{[^}]*position: 'sticky', top: 0,/)
    }
  })

  it('keeps a sticky band with the page background on top of the pages without the top nav', () => {
    expect(readFile('components/ui/StatusBarBand.tsx')).toMatch(/position: 'sticky', top: 0,[^}]*background: 'var\(--bg\)'/)
    for (const route of ['planes', 'login', 'register']) {
      expect(readFile(`app/${route}/layout.tsx`), route).toContain('<StatusBarBand />{children}')
    }
  })

  it('lays the page out as a column that ends in a spacer as tall as the fixed bottom nav: no view reserves its space', () => {
    const css = readFile('app/globals.css')
    expect(css).toContain('body { display: flex; flex-direction: column; min-height: 100dvh; }')
    expect(css).toContain('body > main { flex: 1 0 auto; display: flex; flex-direction: column; }')
    expect(css).toContain('body > main > * { width: 100%; }')
    expect(css).not.toMatch(/padding-bottom:[^;]*--bottom-nav-height/)
    expect(readFile('app/layout.tsx')).toContain('<main>{children}</main>')
    // Padding on body leaves an empty strip above the bottom nav.
    const paddingOnBody = listSrcFiles()
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && /body\.style\.padding/.test(readFile(f)))
    expect(paddingOnBody).toEqual([])

    const navbar = readFile('components/Navbar.tsx')
    const bottomNav = navbar.slice(navbar.indexOf('data-navbar="bottom"'))
    expect(bottomNav.slice(0, bottomNav.indexOf('}}>'))).toMatch(/position: 'fixed', bottom: 0, left: 0, right: 0, order: 1,[^]*zIndex: 99,/)
    // Its place in the flow is as tall as the nav itself: 1px border + the row + the home indicator.
    const row = Number(bottomNav.match(/height: '(\d+)px'/)?.[1])
    expect(navbar).toContain(`<div aria-hidden style={{ order: 1, flexShrink: 0, height: 'calc(${row + 1}px + env(safe-area-inset-bottom, 0px))' }} />\n          <nav data-navbar="bottom"`)
    expect(css).toContain(`--bottom-nav-height: calc(${row + 1}px + env(safe-area-inset-bottom, 0px));`)
    // The play button rises above the bar: bars that sit on the nav pad by exactly that (--bottom-nav-overhang).
    const overhang = Number(bottomNav.match(/marginTop: '-(\d+)px'/)?.[1])
    expect(overhang).toBeGreaterThan(0)
    expect(css).toContain(`--bottom-nav-overhang: ${overhang}px;`)
  })

  it('never sizes a view by the whole screen: with the nav bars a short page scrolls into an empty strip', () => {
    // Without the Navbar, or (global-error) without globals.css.
    const withoutBars = /^app\/(admin|login|register|planes|coach\/sesion)\/|\/score(-grupo)?\/|^app\/global-error\.tsx$|ScorerMessageScreen|StepCelebration/
    const offenders = listSrcFiles()
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !withoutBars.test(f))
      .filter((f) => /(minHeight|min-height):\s*['"`]?(calc\()?100d?vh|min-h-(screen|dvh)/.test(readFile(f)))
    expect(offenders).toEqual([])
  })

  it('gives the installed iOS app a 180px PNG icon: iOS ignores an SVG one and shows a generic letter', () => {
    const png = fs.readFileSync(path.join(SRC, 'app/apple-icon.png'))
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
    expect(readFile('app/layout.tsx')).not.toContain('rel="apple-touch-icon"')
  })
})

/**
 * Canario post-incidente tAIger+ (2026-05-06): chat se cortaba a mitad de
 * SSE, "Error de conexión" en mobile, footer global tapaba el input bar,
 * pill "Gracias por tu feedback" persistía, no había botón Reintentar.
 * Estos tests bloquean push si alguien revierte cualquiera de los 5 fixes.
 */
describe('Canario tAIger+: chat coach (fixes 2026-05-06)', () => {
  it('route.ts del coach mantiene maxDuration en 300s', () => {
    const route = readFile('app/api/taiger/chat/route.ts')
    expect(
      /export\s+const\s+maxDuration\s*=\s*300\b/.test(route),
      'maxDuration debe ser 300s. Si lo bajan a 30s, el SSE se corta cuando ' +
      'el coach hace tool-calling largo y el cliente cae en "Error de conexión".',
    ).toBe(true)
  })

  it('route.ts del coach emite heartbeat SSE periódico', () => {
    // El motor del stream (heartbeat + tool-loop) se extrajo a chat-engine.ts (PR1 refactor).
    const route = readFile('golf/coach/chat-engine.ts')
    // Debe haber un comment frame `: keepalive\n\n` y un setInterval/clearInterval que lo dispare.
    expect(
      route.includes(': keepalive') && /setInterval\s*\(/.test(route) && /clearInterval\s*\(/.test(route),
      'El stream del coach necesita heartbeat (`: keepalive`) cada N segundos ' +
      'para evitar que proxies CDN/móvil cierren conexiones idle entre tool calls.',
    ).toBe(true)
  })

  it('chat container usa 100dvh (no 100vh) para respetar teclado virtual', () => {
    const page = readFile('app/coach/sesion/[id]/page.tsx')
    expect(
      page.includes('100dvh'),
      'El shell del chat debe usar `100dvh`. Con `100vh` en mobile el input ' +
      'queda detrás del teclado virtual o de la URL bar dinámica.',
    ).toBe(true)
    expect(
      /height:\s*['"`]calc\(100vh\b/.test(page),
      'No usar `calc(100vh - X)` en mobile — preferir `100dvh`.',
    ).toBe(false)
  })

  it('GlobalFooter oculta el footer global en /coach/sesion/*', () => {
    expect(
      footerVisible('/coach/sesion/abc'),
      'Con el footer en /coach/sesion aparece debajo del input bar del chat en mobile ' +
      '(barra de "Escribe tu mensaje" queda flotando incómoda).',
    ).toBe(false)
  })

  // Tras el refactor PR1 (18-jun), la lógica del chat se extrajo de page.tsx a
  // hooks/componentes en la misma ruta. Los canarios apuntan ahora al HOOK y al
  // componente que son la fuente de verdad (mismo patrón que el canario del
  // scorer, ver abajo). El comportamiento es idéntico — solo se movió código.
  it('chat coach renderiza botón Reintentar en errores de conexión', () => {
    const retryBar = readFile('app/coach/sesion/[id]/components/RetryBar.tsx')
    const chatHook = readFile('app/coach/sesion/[id]/hooks/useTaigerChat.ts')
    expect(
      retryBar.includes('Reintentar') && /onRetry/.test(retryBar) && /handleRetry/.test(chatHook),
      'El banner de error del chat debe tener botón "Reintentar" cableado ' +
      'a un handler (handleRetry) que rellame sendFollowUp con el último turno ' +
      'del usuario.',
    ).toBe(true)
  })

  it('SSE reader del coach buffera chunks (multi-byte UTF-8 + frames partidos)', () => {
    // Tras unificar el loop de bytes (PR2), el buffer SSE vive en el decoder
    // compartido sseParser.createSseDecoder (única fuente de verdad, cubierto por
    // sseParser.test.ts). El canario guarda el invariante del fix P0 11-may EN ESE
    // módulo, y verifica que el hook lo consuma en vez de un loop inline propio.
    const decoder = readFile('app/coach/sesion/[id]/hooks/sseParser.ts')
    const chatHook = readFile('app/coach/sesion/[id]/hooks/useTaigerChat.ts')

    // 1. decoder.decode debe usarse con {stream: true} para evitar romper
    //    acentos/emojis cuando un byte multi-byte UTF-8 cae al final del chunk.
    expect(
      /decoder\.decode\(\w+,\s*\{\s*stream:\s*true\s*\}\)/.test(decoder),
      'TextDecoder.decode debe llamarse con {stream:true} en el decoder SSE ' +
      'para acumular bytes multi-byte UTF-8 incompletos entre reads. Sin esto, ' +
      'acentos y emojis del coach se rompen al azar.',
    ).toBe(true)

    // 2. Debe haber un buffer string que se acumule entre reads y se parta por \n\n
    //    (separador SSE real). Sin buffer, frames partidos entre chunks TCP caen
    //    en el catch silencioso y el cliente pierde tokens.
    expect(
      /let\s+buffer\s*=\s*['"]['"]/i.test(decoder) &&
        /buffer\s*\+=\s*decoder\.decode/.test(decoder) &&
        /split\(['"]\\n\\n['"]\)/.test(decoder),
      'El decoder SSE debe acumular en un buffer string entre reads y partir por ' +
      '"\\n\\n" (let buffer = ""; buffer += decoder.decode(...); buffer.split("\\n\\n")). ' +
      'Sin esto un frame partido a mitad de JSON falla parse silencioso y se pierde texto.',
    ).toBe(true)

    // 3. El hook del chat DEBE consumir el decoder compartido — no reintroducir un
    //    loop de buffer propio que podría regresar el bug (anti-decoración).
    expect(
      /createSseDecoder\(\)/.test(chatHook),
      'useTaigerChat debe consumir createSseDecoder (decoder de bytes compartido) ' +
      'en vez de un loop de buffer inline propio — evita regresar el fix P0 11-may.',
    ).toBe(true)
  })
})

describe('Canario: Scorer ronda-libre — sin use-before-declaration en TDZ', () => {
  // Bug 12-may-2026 (Juanjo en cancha): hasStrokeAdvantage hacía closure sobre
  // modoJuego/formatoJuego que estaban declarados MÁS ABAJO en la misma función.
  // Al invocarse sincrónicamente right después de su definición → TDZ
  // ReferenceError → error boundary → pantalla blanca en cancha.
  //
  // Fix estructural (13-may-2026, Task 3 scorer-refactor): los cálculos derivados
  // se extrajeron a useScoreboardCalc. modoJuego/formatoJuego se declaran al TOP
  // del hook, antes de la closure, garantizado por esta suite.
  // El canario ahora verifica el HOOK (fuente de verdad) en vez de page.tsx.
  //
  // Cleanup 17-may-2026 (Nit 8): patrones tightened para sobrevivir refactors
  // — aceptan `const`/`let`/`var`, type annotations (`: ModoJuego`), y los dos
  // nombres del callback (`hasStrokeAdvantage` legacy, `strokeAdvantageOn` actual).
  const HOOK = 'app/ronda-libre/[codigo]/score/hooks/useScoreboardCalc.ts'

  // `const modoJuego = ...`, `let modoJuego = ...`, `const modoJuego: ModoJuego = ...`.
  const MODO_DECL_RE = /\b(?:const|let|var)\s+modoJuego\b\s*(?::[^=]+)?=/
  const FORMATO_DECL_RE = /\b(?:const|let|var)\s+formatoJuego\b\s*(?::[^=]+)?=/
  // Acepta ambos nombres históricos del callback. Si futuros refactors renombran
  // de nuevo, agregar el alias acá — no aflojar el patrón.
  const CLOSURE_RE = /\b(?:const|let|var)\s+(?:hasStrokeAdvantage|strokeAdvantageOn)\b\s*(?::[^=]+)?=/

  it('modoJuego declarado ANTES de la closure que captura sobre él', () => {
    const src = readFile(HOOK)
    const decl = src.search(MODO_DECL_RE)
    const closure = src.search(CLOSURE_RE)
    expect(decl, 'No encuentro declaración de modoJuego en useScoreboardCalc (regex MODO_DECL_RE)').toBeGreaterThan(-1)
    expect(closure, 'No encuentro closure strokeAdvantageOn/hasStrokeAdvantage en useScoreboardCalc (regex CLOSURE_RE)').toBeGreaterThan(-1)
    expect(decl,
      'TDZ: modoJuego debe declararse ANTES de la closure que lo captura. Fix estructural del bug 12-may.'
    ).toBeLessThan(closure)
  })

  it('formatoJuego declarado ANTES de la closure que captura sobre él', () => {
    const src = readFile(HOOK)
    const decl = src.search(FORMATO_DECL_RE)
    const closure = src.search(CLOSURE_RE)
    expect(decl, 'No encuentro declaración de formatoJuego en useScoreboardCalc (regex FORMATO_DECL_RE)').toBeGreaterThan(-1)
    expect(decl,
      'TDZ: formatoJuego debe declararse ANTES de la closure que lo captura. Mismo patrón que el bug 12-may.'
    ).toBeLessThan(closure)
  })
})

/**
 * Canario: API endpoints + componentes del nuevo flow "Organizar Campeonato"
 * (Waves 1-3 de feat/organizar-campeonato — 2026-05-11).
 *
 * Bloquea que alguien elimine por accidente cualquiera de los endpoints
 * del editor de torneos, las simulaciones de formato, o el shell del live
 * polimórfico. Si alguno desaparece, el flow entero se rompe en prod.
 *
 * Usamos paths relativos al root del proyecto (no a src/) — `ROOT` apunta
 * a la raíz, no al directorio src/ que usa el `readFile()` de arriba.
 */
const ROOT = path.resolve(__dirname, '..', '..')

function rootExists(relativePath: string): boolean {
  return fs.existsSync(path.join(ROOT, relativePath))
}

function rootRead(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf-8')
}

describe('Canary: tournament drafts API + frontend (feat/organizar-campeonato)', () => {
  it('endpoint create draft existe', () => {
    expect(rootExists('src/app/api/torneos/draft/route.ts')).toBe(true)
  })

  it('endpoint [id] handlers existe', () => {
    expect(rootExists('src/app/api/torneos/draft/[id]/route.ts')).toBe(true)
  })

  it('endpoint assistant existe', () => {
    expect(rootExists('src/app/api/torneos/draft/[id]/assistant/route.ts')).toBe(true)
  })

  it('endpoint preview existe', () => {
    expect(rootExists('src/app/api/torneos/draft/[id]/preview/route.ts')).toBe(true)
  })

  it('endpoint create-tournament existe', () => {
    expect(rootExists('src/app/api/torneos/draft/[id]/create-tournament/route.ts')).toBe(true)
  })

  it('endpoint duplicate-from existe', () => {
    expect(rootExists('src/app/api/torneos/draft/duplicate-from/[tournamentId]/route.ts')).toBe(true)
  })

  it('cron cleanup-drafts existe', () => {
    expect(rootExists('src/app/api/cron/cleanup-drafts/route.ts')).toBe(true)
  })

  it('schema zod del config exporta tournamentConfigSchema y partial', () => {
    const content = rootRead('src/lib/draft/schema.ts')
    expect(content).toMatch(/export const tournamentConfigSchema/)
    expect(content).toMatch(/export const tournamentConfigPartialSchema/)
  })

  it('upgrade-config define CURRENT_SCHEMA_VERSION', () => {
    const content = rootRead('src/lib/draft/upgrade-config.ts')
    expect(content).toMatch(/CURRENT_SCHEMA_VERSION/)
  })

  it('vercel.json tiene cron de cleanup', () => {
    const content = rootRead('vercel.json')
    expect(content).toMatch(/cleanup-drafts/)
  })

  it('TournamentDraftEditor componente raiz existe', () => {
    expect(rootExists('src/app/organizador/nuevo/TournamentDraftEditor.tsx')).toBe(true)
  })

  it('NuevoTorneoForm legacy fue eliminado', () => {
    expect(rootExists('src/app/organizador/nuevo/NuevoTorneoForm.tsx')).toBe(false)
  })

  it('AssistantPanel existe', () => {
    expect(rootExists('src/components/tournament-draft/AssistantPanel.tsx')).toBe(true)
  })

  it('Live polimorfico existe (page + LiveView)', () => {
    expect(rootExists('src/app/torneo/[slug]/en-vivo/page.tsx')).toBe(true)
    expect(rootExists('src/app/torneo/[slug]/en-vivo/LiveView.tsx')).toBe(true)
  })

  it('Los 6 simuladores de formato existen', () => {
    const sims = [
      'individual-stroke',
      'individual-stableford',
      'team-best-ball',
      'team-scramble',
      'team-foursome',
      'match-play-1v1',
    ]
    for (const s of sims) {
      expect(
        rootExists(`src/lib/draft/simulators/${s}.ts`),
        `Simulador faltante: src/lib/draft/simulators/${s}.ts`,
      ).toBe(true)
    }
  })
})

/**
 * Post-incidente 19-may-2026: /coach crasheaba con TypeError porque
 * `historical_rounds.par_per_hole` es JSONB objeto (`{"1":4,...}`), NO array.
 * `lastRound?.par_per_hole?.reduce(...)` lanzaba "reduce is not a function" y
 * el error boundary mostraba "Algo salió mal" sin loguear nada.
 *
 * Estos canarios bloquean cualquier regresión que vuelva a llamar métodos de
 * Array (.reduce/.slice/.map/.length) directo sobre par_per_hole en
 * /coach/page.tsx, y exigen que ambos error boundaries del módulo capturen
 * el error vía captureError().
 */
describe('Canary: /coach no rompe con par_per_hole como JSONB objeto (19-may-2026)', () => {
  it('coach/page.tsx no menciona par_per_hole (lee rondas normalizadas, PR3 Ola 1)', () => {
    const content = rootRead('src/app/coach/page.tsx')
    expect(
      /par_per_hole/.test(content),
      'coach/page.tsx no lee par_per_hole: los pares llegan normalizados (fetchRondasNormalizadas → resumenMentalDelCoach)',
    ).toBe(false)
  })

  it('coach/page.tsx no llama métodos de Array directo sobre par_per_hole', () => {
    const content = rootRead('src/app/coach/page.tsx')
    // .reduce/.slice/.map/.length sobre par_per_hole crashean cuando el valor
    // es {"1":4,"2":4,...}. Forzar normalización vía parPerHoleArray primero.
    const badPatterns = [
      /par_per_hole\??\.reduce\b/,
      /par_per_hole\??\.slice\b/,
      /par_per_hole\??\.map\b/,
      /par_per_hole\??\.length\b/,
    ]
    for (const pat of badPatterns) {
      expect(
        pat.test(content),
        `PELIGRO: coach/page.tsx usa ${pat.source} directo sobre par_per_hole — crashea con JSONB objeto. Normalizar con parPerHoleArray primero.`,
      ).toBe(false)
    }
  })

  it('coach/error.tsx usa RouteErrorBoundary (captura vía componente compartido)', () => {
    const content = rootRead('src/app/coach/error.tsx')
    expect(content).toMatch(/RouteErrorBoundary/)
  })

  it('coach/sesion/[id]/error.tsx usa RouteErrorBoundary', () => {
    const content = rootRead('src/app/coach/sesion/[id]/error.tsx')
    expect(content).toMatch(/RouteErrorBoundary/)
  })
})

/**
 * Post-sweep 19-may-2026: TODOS los app/**\/error.tsx deben delegar a
 * <RouteErrorBoundary>, que es el único lugar donde llamamos a captureError().
 *
 * Antes del sweep, 13 de 14 boundaries descartaban el `error` prop con
 * `function Error({ reset })` y la app entera era ciega a crashes en producción
 * (error_logs vacía por 7+ días a pesar del incidente real de /coach).
 *
 * Estos canarios bloquean cualquier regresión a ese patrón:
 *  1. Todo error.tsx debe importar RouteErrorBoundary.
 *  2. Ningún error.tsx debe destructurar `{ reset }` solo (descarta el error).
 *  3. RouteErrorBoundary mismo debe llamar captureError — si alguien lo
 *     "simplifica" rompiendo la observabilidad, el canario lo bloquea.
 */
describe('Canary: error.tsx app-wide usan RouteErrorBoundary (19-may-2026)', () => {
  const ALL_ERROR_BOUNDARIES = [
    'src/app/error.tsx',
    'src/app/admin/error.tsx',
    'src/app/coach/error.tsx',
    'src/app/coach/sesion/[id]/error.tsx',
    'src/app/dashboard/error.tsx',
    'src/app/importar/error.tsx',
    'src/app/organizador/[slug]/jugadores/error.tsx',
    'src/app/organizador/[slug]/scoring/error.tsx',
    'src/app/perfil/error.tsx',
    'src/app/perfil/historial/error.tsx',
    'src/app/perfil/stats/error.tsx',
    'src/app/ronda-libre/[codigo]/error.tsx',
    'src/app/ronda-libre/[codigo]/score/error.tsx',
    'src/app/torneo/[slug]/error.tsx',
  ]

  for (const file of ALL_ERROR_BOUNDARIES) {
    it(`${file} usa RouteErrorBoundary con context único`, () => {
      const content = rootRead(file)
      expect(
        /RouteErrorBoundary/.test(content),
        `${file} debe delegar a <RouteErrorBoundary> — único componente que llama captureError. Patrón: 3 líneas, ver src/app/error.tsx`,
      ).toBe(true)
      expect(
        /context\s*=\s*['"]/.test(content),
        `${file} debe pasar un context="..." literal (ej: 'dashboard.render') — sin esto los crashes no se categorizan en error_logs/PostHog`,
      ).toBe(true)
    })

    it(`${file} NO descarta el error prop (patrón ciego anterior)`, () => {
      const content = rootRead(file)
      // Patrón roto: `function Error({ reset })` o `function Error({ reset }: ...)`
      // — destructura solo reset y descarta error. Causó 7+ días sin telemetría.
      const blindPattern = /function\s+Error\s*\(\s*\{\s*reset\s*\}/
      expect(
        blindPattern.test(content),
        `PELIGRO: ${file} destructura solo { reset } — descarta el error prop. Usar el patrón de RouteErrorBoundary con {...props}.`,
      ).toBe(false)
    })
  }

  it('RouteErrorBoundary llama captureError (única fuente de telemetría)', () => {
    const content = rootRead('src/components/ui/RouteErrorBoundary.tsx')
    expect(
      /captureError/.test(content) && /error-tracking/.test(content),
      'RouteErrorBoundary DEBE llamar captureError — es el único lugar donde la app captura crashes de render. Si esto se rompe, los 14 boundaries quedan ciegos otra vez.',
    ).toBe(true)
  })
})

/**
 * Canario: frontera de confianza de getPageUser (06-jun-2026)
 *
 * getPageUser() lee getSession() (decodifica el JWT de la cookie SIN validarlo
 * contra el servidor de Supabase). Solo es seguro en rutas que el middleware
 * REDIRIGE a /login si no hay user válido (las de `protectedRoutes`): ahí un
 * token forjado/expirado nunca llega a renderizar la página. En rutas PÚBLICAS
 * (torneo, tarjeta) getSession() podría devolver un viewer forjado → usar
 * getUser(). Este canario convierte esa regla en garantía ejecutable: si alguien
 * usa getPageUser en una ruta no protegida, el test falla y no se puede pushear.
 *
 * Debe mantenerse sincronizado con `protectedRoutes` en src/proxy.ts.
 */
describe('Canario: getPageUser solo en rutas protegidas (frontera de confianza)', () => {
  // Mismos prefijos que protectedRoutes en src/proxy.ts (sin la barra inicial).
  const PROTECTED_PREFIXES = ['dashboard', 'perfil', 'coach', 'organizador', 'admin', 'importar', 'ronda-libre/nueva']
  const APP_DIR = path.join(SRC, 'app')

  function walk(dir: string): string[] {
    const out: string[] = []
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) out.push(...walk(full))
      else if (entry.isFile() && (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts'))) out.push(full)
    }
    return out
  }

  // Ruta app-relativa con separadores POSIX (ej: 'organizador/[slug]/editar/page.tsx').
  const appRel = (full: string) => path.relative(APP_DIR, full).split(path.sep).join('/')
  const importsHelper = (full: string) => /from ['"]@\/lib\/auth\/getPageUser['"]/.test(fs.readFileSync(full, 'utf-8'))

  const filesUsingHelper = walk(APP_DIR).filter(importsHelper)

  it('hay al menos una página usando getPageUser (sanity del propio canario)', () => {
    expect(filesUsingHelper.length).toBeGreaterThan(0)
  })

  filesUsingHelper.forEach((full) => {
    const rel = appRel(full)
    it(`app/${rel} está bajo una ruta protegida`, () => {
      const ok = PROTECTED_PREFIXES.some((p) => rel === p || rel.startsWith(p + '/'))
      expect(
        ok,
        `PELIGRO: app/${rel} usa getPageUser() pero su ruta NO está en protectedRoutes. ` +
          `En una ruta no redirigida a /login, getSession() puede devolver un usuario forjado. ` +
          `Usar supabase.auth.getUser() ahí, o agregar el prefijo a protectedRoutes en proxy.ts.`,
      ).toBe(true)
    })
  })

  // Excepción del middleware (09-oct-2026): SÓLO las rutas en vivo que pollean los
  // espectadores salen antes del bloque de sesión (son su propia frontera: sin
  // cookies, o getClaims + refresh propio). Cualquier otra /api sigue pasando por getUser().
  it('proxy.ts: la salida temprana de rutas en vivo cubre SÓLO /api/(torneo|ronda-libre)/X/(live|neto|hcp)', () => {
    const proxy = fs.readFileSync(path.join(SRC, 'proxy.ts'), 'utf-8')
    const m = proxy.match(/const esApiEnVivo = (\/.+\/)\.test\(pathname\)/)
    expect(m, 'falta esApiEnVivo en proxy.ts').toBeTruthy()
    const re = new Function(`return ${m![1]}`)() as RegExp
    for (const ok of ['/api/torneo/copa/live', '/api/torneo/copa/neto', '/api/ronda-libre/ABC123/live', '/api/ronda-libre/ABC123/hcp']) {
      expect(re.test(ok), ok).toBe(true)
    }
    for (const no of ['/api/ronda-libre/create', '/api/torneo/copa/live/x', '/api/torneos/copa/players', '/api/admin/hole-scores', '/api/gwi/ronda-libre/ABC', '/torneo/copa/live', '/api/ronda-libre/ABC/live?x=1', '/api/push/follow']) {
      expect(re.test(no), no).toBe(false)
    }
    // Y para que valga como frontera, cada una de esas rutas existe y verifica sesión por sí sola.
    for (const r of ['torneo/[slug]/neto/route.ts', 'ronda-libre/[codigo]/hcp/route.ts']) {
      expect(fs.readFileSync(path.join(APP_DIR, 'api', r), 'utf-8')).toMatch(/auth\.getClaims\(\)/)
    }
  })

  // Rutas públicas conocidas: NUNCA deben usar getPageUser.
  const PUBLIC_PAGES = ['torneo/[slug]/page.tsx', 'tarjeta/[id]/page.tsx']
  PUBLIC_PAGES.forEach((rel) => {
    it(`ruta pública app/${rel} NO usa getPageUser`, () => {
      const full = path.join(APP_DIR, rel)
      if (!fs.existsSync(full)) return // si se renombra/elimina, no romper el canario
      expect(
        importsHelper(full),
        `PELIGRO: app/${rel} es ruta pública (no redirige a /login) y usa getPageUser(). ` +
          `Debe usar supabase.auth.getUser() — es la frontera de confianza real ahí.`,
      ).toBe(false)
    })
  })
})
