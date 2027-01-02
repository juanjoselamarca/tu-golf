// Canario: un body malformado se responde con 400, no con 500.
// `await req.json()` suelto revienta con un JSON cortado, y desestructurar un `null` también: el cliente recibía un
// 500 y varias rutas dejaban un error falso en `error_logs`. Dos partes: las rutas arregladas, llamadas de verdad, y
// un escaneo de las lecturas sin `try` ni `.catch`. El escaneo NO ve un `null` desestructurado fuera del `try` (así
// fallaba `/api/game`, que tiene el caso en su propio `route.test.ts`): eso solo lo cubre llamar a la ruta.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { captureError } from '@/lib/error-tracking'

const admin = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u-1' } }, error: null }) }, from: admin.from }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => admin }))
vi.mock('@/lib/admin', () => ({ isAdmin: async () => true }))
vi.mock('@/app/coach/lib/checkCoachAccess', () => ({ canUseCoach: async () => true }))
vi.mock('@/lib/cerebro/admin-auth', () => ({ isCerebroAdmin: async () => true }))
vi.mock('@/lib/rate-limit', async original => ({
  ...(await original<object>()), checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
type Ruta = [nombre: string, metodo: string, cargar: () => Promise<unknown>]
const RUTAS: Ruta[] = [
  ['admin/actions/sql', 'POST', () => import('@/app/api/admin/actions/sql/route')],
  ['admin/cerebro/sources', 'POST', () => import('@/app/api/admin/cerebro/sources/route')],
  ['admin/cerebro/sources/[slug]', 'PATCH', () => import('@/app/api/admin/cerebro/sources/[slug]/route')],
  ['admin/cerebro/weights', 'PUT', () => import('@/app/api/admin/cerebro/weights/route')],
  ['admin/health-check/escalate', 'POST', () => import('@/app/api/admin/health-check/escalate/route')],
  ['admin/health-check/fix', 'POST', () => import('@/app/api/admin/health-check/fix/route')],
  ['admin/hole-scores', 'PATCH', () => import('@/app/api/admin/hole-scores/route')],
  ['admin/recompute-indice', 'POST', () => import('@/app/api/admin/recompute-indice/route')],
  ['admin/rondas-libres/[id]/scores', 'PATCH', () => import('@/app/api/admin/rondas-libres/[id]/scores/route')],
  ['admin/taiger/playground', 'POST', () => import('@/app/api/admin/taiger/playground/route')],
  ['admin/users/[id]', 'PATCH', () => import('@/app/api/admin/users/[id]/route')],
  ['import/confirm', 'POST', () => import('@/app/api/import/confirm/route')],
  ['ronda-libre/create', 'POST', () => import('@/app/api/ronda-libre/create/route')],
  ['rounds/import', 'POST', () => import('@/app/api/rounds/import/route')],
  ['taiger/chat', 'POST', () => import('@/app/api/taiger/chat/route')],
  ['taiger/feedback', 'POST', () => import('@/app/api/taiger/feedback/route')],
  ['taiger/message-feedback', 'POST', () => import('@/app/api/taiger/message-feedback/route')],
]

describe('body malformado → 400 y nada escrito', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('ANTHROPIC_API_KEY', 'clave-de-prueba')
  })
  describe.each(RUTAS)('%s %s', (_nombre, metodo, cargar) => {
    it.each([['null', 'null'], ['JSON cortado', '{"a":']])('%s', async (_caso, body) => {
      const handler = ((await cargar()) as Record<string, Handler>)[metodo]
      const res = await handler(new Request('http://x/api', { method: metodo, body }), {
        params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111', slug: 'x' }),
      })
      expect(res.status).toBe(400)
      expect(admin.from).not.toHaveBeenCalled()
      expect(admin.rpc).not.toHaveBeenCalled()
    })
  })
})

it('taiger/followups: body cortado → 200 sin sugerencias (su contrato) y sin error falso en el registro', async () => {
  vi.clearAllMocks()
  vi.stubEnv('ANTHROPIC_API_KEY', 'clave-de-prueba')
  const { POST } = (await import('@/app/api/taiger/followups/route')) as unknown as Record<string, (r: Request) => Promise<Response>>
  const res = await POST(new Request('http://x/api', { method: 'POST', body: '{"a":' }))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ followups: [] })
  expect(captureError).not.toHaveBeenCalled()
})

/** Pendientes conocidos: se sacan de acá al arreglarlos. */
const PENDIENTES = [
  'fedegolf/vincular/route.ts', // la cambia el PR #1265
]

/** Lecturas del body sin `.catch(` ni un `try {` en la misma línea o en la anterior. */
function lecturasSueltas(codigo: string): number {
  const lineas = codigo.split(/\r?\n/)
  return lineas.filter((l, i) =>
    /await (req|request)\.json\(\)(?!\s*\.catch\()/.test(l) && !/^\s*\/\//.test(l)
    && !/try \{/.test(l) && !/^\s*try \{\s*$/.test(lineas[i - 1] ?? '')).length
}

describe('ninguna ruta lee el body sin `try` ni `.catch`', () => {
  const api = join(process.cwd(), 'src', 'app', 'api')
  const rutas = (readdirSync(api, { recursive: true }) as string[]).map(r => r.replace(/\\/g, '/')).filter(r => r.endsWith('route.ts'))

  it('el detector distingue la lectura suelta de la protegida', () => {
    expect(lecturasSueltas('const b = await req.json()')).toBe(1)
    expect(lecturasSueltas('const b = await req.json().catch(() => null)')).toBe(0)
    expect(lecturasSueltas('try {\n  b = await request.json()\n} catch {}')).toBe(0)
  })

  it('solo quedan los pendientes conocidos', () => {
    expect(rutas.length).toBeGreaterThan(100)
    const sueltas = rutas.filter(r => lecturasSueltas(readFileSync(join(api, r), 'utf8')) > 0)
    expect(sueltas.sort()).toEqual(PENDIENTES)
  })
})
