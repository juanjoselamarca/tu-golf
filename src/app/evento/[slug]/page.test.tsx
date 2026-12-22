// @vitest-environment jsdom
// Portada del «Torneo dos formatos» renderizada por la página real con la capa de datos real y un cliente de
// Supabase falso que imita la RLS: el anónimo no recibe la fila si uno de los dos torneos no es público.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

type Torneo = Record<string, unknown> & { id: string; status: string }
let fila: Record<string, unknown> | null = null
let torneos: Torneo[] = []
let esOrganizador = false
/** Sesión de quien abre la portada (null = anónimo). */
let usuario: string | null = null
/** Tarjetas en curso (`rondas_libres`) con su grupo de torneo. */
let tarjetasDB: Array<{
  id: string; codigo: string; admin_user_id: string; torneoSlug: string; grupo: string
  /** La salida del grupo (sin hora = sola) y su orden; el formato y los hoyos salen del torneo. */
  tee?: string | null; orden?: number
}> = []
let fallaTarjetas = false
/** Error de `auth.getUser()` (null = sin error). */
let errorAuth: { name: string; status: number } | null = null
/** `auth.getUser()` rechaza la promesa (excepción, no `error`). */
let getUserRechaza = false
const consultas: string[] = []
/** Columnas pedidas a `tournament_groups`: la hora de salida es pública; quién anota no. */
const columnasDeGrupos: string[] = []

const PUBLICOS = ['open', 'in_progress', 'closed', 'published']
/** Primera salida de cada torneo por slug (por defecto solo el Padre-Hijo, a las 10:30 de Chile). */
let salidasPorSlug: Record<string, string> = {}

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => getUserRechaza ? Promise.reject(new Error('fetch failed')) : ({ data: { user: errorAuth ? null : usuario ? { id: usuario, email: `${usuario}@club.cl` } : null }, error: errorAuth }) },
    from: (tabla: string) => {
      consultas.push(tabla)
      const b: Record<string, unknown> = {}
      let quien: string | null = null
      let soloTorneos: string[] | null = null
      let columnas = ''
      for (const m of ['eq', 'order', 'limit', 'not']) b[m] = () => b
      b.select = (c: string) => { columnas = c; if (tabla === 'tournament_groups') columnasDeGrupos.push(c); return b }
      b.in = (c: string, v: string[]) => { if (c === 'tournament_groups.tournament_id') soloTorneos = v; return b }
      // El join `tournament_groups!inner(tournament_id)` de la consulta: la tarjeta es de un torneo con ese id.
      const delTorneoPedido = (slug: string) => !soloTorneos || torneos.some(t => t.slug === slug && soloTorneos!.includes(t.id))
      b.match = (f: { admin_user_id: string; admin_mode: boolean }) => { quien = f.admin_mode ? f.admin_user_id : null; return b }
      if (tabla === 'rondas_libres') {
        b.then = (res: (v: unknown) => unknown) => Promise.resolve(fallaTarjetas
          ? { data: null, error: { message: 'timeout' } }
          : { data: tarjetasDB.filter(t => t.admin_user_id === quien && delTorneoPedido(t.torneoSlug)).map(t => {
            const tor = torneos.find(x => x.slug === t.torneoSlug)
            return { id: t.id, codigo: t.codigo, course_name: null, formato_juego: tor?.formato_juego ?? 'stroke_play', hoyo_inicio: tor?.hoyo_inicio ?? 1, holes: tor?.hole_count ?? 18 }
          }), error: null },
        ).then(res)
        return b
      }
      if (tabla === 'tournament_groups') {
        // Primera salida de cada torneo (portada): el Padre-Hijo sale a las 10:30 de Chile.
        b.then = (res: (v: unknown) => unknown) => Promise.resolve(columnas === 'tournament_id, tee_time' ? {
          data: torneos.filter(t => salidasPorSlug[t.slug as string]).map(t => ({ tournament_id: t.id, tee_time: salidasPorSlug[t.slug as string] })),
          error: null,
        } : {
          data: tarjetasDB.map(t => {
            const tor = torneos.find(x => x.slug === t.torneoSlug)
            return {
              id: `g-${t.id}`, ronda_libre_id: t.id, name: t.grupo, tee_time: t.tee ?? null, sort_order: t.orden ?? null,
              tournaments: { slug: t.torneoSlug, name: t.torneoSlug, formato_juego: tor?.formato_juego ?? 'stroke_play' },
            }
          }),
          error: null,
        }).then(res)
        return b
      }
      if (tabla === 'categories') {
        // Los lados de la Ryder: su nombre en la portada pierde el «Junior vs Senior».
        b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [
          { id: 'c1', name: 'Junior', tournament_id: 't1' }, { id: 'c2', name: 'Senior', tournament_id: 't1' },
        ], error: null }).then(res)
        return b
      }
      // RLS: tournaments → públicos o del organizador; la fila del evento → solo si se leen los dos torneos.
      const visibles = () => torneos.filter(t => esOrganizador || PUBLICOS.includes(t.status))
      b.maybeSingle = async () => {
        if (tabla !== 'torneos_dos_formatos' || !fila) return { data: null, error: null }
        const v = visibles().map(t => t.id)
        const ok = v.includes(fila.torneo_primero as string) && v.includes(fila.torneo_segundo as string)
        return { data: ok ? fila : null, error: null }
      }
      b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: visibles(), error: null }).then(res)
      return b
    },
  }),
}))
// Marcador de la Ryder en la portada: el `/live` responde una copa 2 a 1 (Junior arriba).
const copaEnVivo = {
  lados: { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } },
  marcador: { oficial: { A: 2, B: 1 }, proyectado: { A: 2, B: 1 }, enJuego: 0, porCerrar: 0, decidida: false },
}
const loadEnVivo = vi.fn(async (_slug: string) => ({ status: 'ok', data: { copa: copaEnVivo }, edadSegundos: 0 }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: (slug: string) => loadEnVivo(slug) }))
vi.mock('@/components/torneo/MarcadorDeLaPortada', () => ({
  ALTO_TIRA_DE_LA_PORTADA_PX: 52,
  ALTO_DEL_MARCADOR_DE_LA_PORTADA_PX: 104,
  MarcadorDeLaPortada: ({ copa }: { copa: typeof copaEnVivo }) => <p>{`${copa.lados.A.nombre} ${copa.marcador.oficial.A} · ${copa.lados.B.nombre} ${copa.marcador.oficial.B}`}</p>,
}))
const notFound = vi.fn(() => { throw new Error('NEXT_NOT_FOUND') })
const redirect = vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT ${url}`) })
vi.mock('next/navigation', () => ({ notFound: () => notFound(), redirect: (url: string) => redirect(url), useRouter: () => ({ refresh: () => {} }) }))
const captureError = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
// Tournament ids where each user holds tournament.view (u1 owns both).
let accesoAlPanel: Record<string, string[]> = {}
vi.mock('@/lib/data/tournaments/viewer-access', () => ({
  viewerCanOrFalse: async (t: { id: string }, userId: string | null | undefined) =>
    !!userId && ((userId === 'u1' ? ['t1', 't2'] : accesoAlPanel[userId]) ?? []).includes(t.id),
}))

import EventoPage, { generateMetadata } from './page'
import { olvidarLoUltimoDelEnVivo } from '@/hooks/useEnVivoDeLaPortada'

const RYDER: Torneo = {
  id: 't1', slug: 'lb-ryder', name: 'Ryder Junior vs Senior', status: 'open', formato_juego: 'match_play', modo_juego: 'neto',
  hole_count: 9, hoyo_inicio: 1, total_rounds: 1, date_start: '2026-12-10', course_name: null, organizer_id: 'u1',
  courses: { nombre: 'Los Leones' },
}
const PH: Torneo = { ...RYDER, id: 't2', slug: 'lb-padre-hijo', name: 'Padre-Hijo', formato_juego: 'scramble', hoyo_inicio: 10 }

async function renderPortada(slug = 'lb-open-x', searchParams: Record<string, string> = {}) {
  const ui = await EventoPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(searchParams) })
  return render(ui)
}

beforeEach(() => {
  olvidarLoUltimoDelEnVivo()
  fila = { id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', organizer_id: 'u1', torneo_primero: 't1', torneo_segundo: 't2' }
  torneos = [PH, RYDER]
  esOrganizador = false
  accesoAlPanel = {}
  usuario = null
  tarjetasDB = []
  fallaTarjetas = false
  errorAuth = null
  getUserRechaza = false
  consultas.length = 0
  notFound.mockClear()
  captureError.mockClear()
  columnasDeGrupos.length = 0
  salidasPorSlug = { 'lb-padre-hijo': '2026-12-10T13:30:00Z' }
  vi.useRealTimers()
})

/** El día del evento, con los dos torneos iniciados. */
function enJuego() {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T15:00:00Z'))
  torneos = [{ ...PH, status: 'in_progress' }, { ...RYDER, status: 'in_progress' }]
}

describe('/evento/[slug]', () => {
  it('anónimo con los dos públicos: nombre, fecha, cancha y dos botones en el orden guardado', async () => {
    await renderPortada()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('LB Open')
    expect(screen.getByText('Jueves 10 dic · C.G. Los Leones')).toBeTruthy()
    expect(screen.queryByText('Torneo dos formatos')).toBeNull()
    const botones = screen.getAllByTestId('portada-boton')
    expect(botones).toHaveLength(2)
    expect(botones[0].getAttribute('href')).toBe('/torneo/lb-ryder')
    expect(botones[0].textContent).toContain('Match play neto·, hoyos 1-9')
    // El lector dice «Match play neto, hoyos 1-9»: el «·» es aria-hidden y una coma sr-only separa los tramos.
    expect(botones[0].querySelector('[aria-hidden="true"]')?.textContent).toBe('·')
    expect(botones[1].getAttribute('href')).toBe('/torneo/lb-padre-hijo')
    expect(botones[1].textContent).toContain('Scramble neto·, hoyos 10-18')
    // Nombre corto: sin el prefijo del evento ni los lados de la copa.
    expect(botones[0].textContent?.startsWith('Ryder')).toBe(true)
    expect(botones[0].style.minHeight).toBe('88px')
  })

  it('todos pueden compartir el evento: «Compartir» abre el link de la portada con el texto de seguirlo en vivo', async () => {
    await renderPortada()
    const compartir = within(screen.getByTestId('portada-compartir')).getByRole('button', { name: 'Compartir' })
    fireEvent.click(compartir)
    const abrir = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }))
    const url = decodeURIComponent(String(abrir.mock.calls[0]?.[0]))
    abrir.mockRestore()
    expect(url).toContain('LB Open en vivo en Golfers+. Sigue el torneo o anota tu tarjeta aquí:')
    expect(url).toContain('/evento/lb-open-x')
  })

  it('el orden guardado manda aunque se invierta', async () => {
    fila = { ...fila!, torneo_primero: 't2', torneo_segundo: 't1' }
    await renderPortada()
    expect(screen.getAllByTestId('portada-boton')[0].getAttribute('href')).toBe('/torneo/lb-padre-hijo')
  })

  it('anónimo con un torneo en borrador: 404 (la portada no se abre hasta que los dos sean públicos)', async () => {
    torneos = [RYDER, { ...PH, status: 'draft' }]
    await expect(renderPortada()).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('organizador con un torneo en borrador: ve la portada con ese botón deshabilitado «Todavía no abre»', async () => {
    esOrganizador = true
    torneos = [RYDER, { ...PH, status: 'draft' }]
    await renderPortada()
    expect(screen.getAllByTestId('portada-boton')).toHaveLength(1)
    const cerrado = screen.getByTestId('portada-boton-cerrado')
    expect(cerrado.getAttribute('aria-disabled')).toBe('true')
    expect(cerrado.getAttribute('href')).toBeNull()
    expect(cerrado.textContent).toContain('Todavía no abre')
  })

  it('organizador (con un torneo en borrador) ve «Panel de <torneo>» en los dos', async () => {
    esOrganizador = true
    usuario = 'u1'
    torneos = [RYDER, { ...PH, status: 'draft' }]
    await renderPortada()
    const paneles = screen.getAllByTestId('portada-panel')
    expect(paneles.map(p => p.getAttribute('href'))).toEqual(['/organizador/lb-ryder/jugadores', '/organizador/lb-padre-hijo/jugadores'])
    expect(paneles.map(p => p.textContent)).toEqual(['Panel de Ryder Junior vs Senior', 'Panel de Padre-Hijo'])
  })

  it('antes del evento: la ficha, sin «Entrar» (todavía no hay tarjetas); cada uno con su hora o «Por jugar»', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T15:00:00Z'))
    await renderPortada()
    expect(screen.getAllByTestId('portada-boton')).toHaveLength(2)
    expect(screen.queryByTestId('portada-en-vivo')).toBeNull()
    expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
    // Una sola hora: el PH la lleva a la derecha; la Ryder, sin hora, la pastilla «Por jugar» (cada tarjeta lo suyo).
    const [ryder, ph] = screen.getAllByTestId('portada-boton')
    expect(within(ph).getByLabelText('Sale a las 10:30').textContent).toBe('10:30')
    expect(ph.textContent).not.toContain('· 10:30')
    expect(within(ryder).getByTestId('portada-pastilla').textContent).toBe('Por jugar')
    expect(ryder.textContent).not.toContain('10:30')
    // El Padre-Hijo por jugar también vigila su en vivo: al empezar, la portada se recarga (no solo con la copa).
    await waitFor(() => expect(loadEnVivo).toHaveBeenCalledWith('lb-padre-hijo'))
  })

  it('en el evento un torneo con inscripciones abiertas nunca dice «Inscripciones abiertas» (inscribe el comité)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T15:00:00Z'))
    salidasPorSlug = {}
    await renderPortada()
    expect(screen.queryByText('Inscripciones abiertas')).toBeNull()
    expect(screen.getAllByTestId('portada-pastilla').map(p => p.textContent)).toEqual(['Por jugar', 'Por jugar'])
    expect(screen.queryByLabelText(/^Sale a las/)).toBeNull()
  })

  it('los dos con hora: cada uno la suya a la derecha, sin pastillas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T15:00:00Z'))
    salidasPorSlug = { 'lb-ryder': '2026-12-10T11:00:00Z', 'lb-padre-hijo': '2026-12-10T13:30:00Z' }
    await renderPortada()
    expect(screen.getByLabelText('Sale a las 08:00')).toBeTruthy()
    expect(screen.getByLabelText('Sale a las 10:30')).toBeTruthy()
    expect(screen.queryByTestId('portada-pastilla')).toBeNull()
  })

  it('Ryder en juego y Padre-Hijo por jugar con hora: la hora a la derecha del Padre-Hijo (diseño v26 · 1)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
    torneos = [PH, { ...RYDER, status: 'in_progress' }]
    await renderPortada()
    const hora = screen.getByLabelText('Sale a las 10:30')
    expect(hora.textContent).toBe('10:30')
    expect(screen.getByTestId('portada-boton').textContent).toContain('Scramble neto·, hoyos 10-18')
    expect(screen.getByTestId('portada-boton').textContent).not.toContain('· 10:30')
  })

  describe('evento en juego: cada uno ve lo suyo', () => {
    it('espectador anónimo: «Ver en vivo» en cada torneo, «Entrar» discreto y cero consultas de quién anota', async () => {
      enJuego()
      tarjetasDB = [{ id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' }]
      await renderPortada()
      const vivos = screen.getAllByTestId('portada-en-vivo')
      expect(vivos.map(v => v.getAttribute('href'))).toEqual(['/torneo/lb-ryder/en-vivo', '/torneo/lb-padre-hijo/en-vivo'])
      // La tarjeta entera es el enlace al en vivo (diseño v26 · 1): nombre, pastilla, chevron y el marcador adentro.
      expect(vivos[0].textContent).toContain('Ryder')
      expect(vivos[0].textContent).toContain('En vivo')
      // La pastilla canónica (StatusChip): punto + mayúsculas, «● EN VIVO» como el diseño v26 · 1.
      const chip = within(vivos[0]).getByTestId('portada-pastilla').firstElementChild as HTMLElement
      expect(chip.style.textTransform).toBe('uppercase')
      expect(chip.querySelector('span')?.style.borderRadius).toBe('50%')
      expect([...vivos[0].querySelectorAll('.sr-only')].at(-1)?.textContent).toBe('Ver en vivo')
      expect(vivos[0].className).toContain('focus-visible:ring-2')
      expect(await within(vivos[0]).findByTestId('portada-marcador-copa')).toBeTruthy()
      expect(screen.queryByTestId('portada-anotar')).toBeNull()
      expect(screen.queryByTestId('portada-panel')).toBeNull()
      const entrar = screen.getByTestId('portada-entrar-para-anotar')
      expect(entrar.textContent).toBe('¿Anotas? Ingresa')
      // Link de texto, no un botón de ancho completo (no compite con «Compartir»), con área táctil de 44 px.
      expect(entrar.className).not.toMatch(/w-full/)
      expect(entrar.style.minHeight).toBe('44px')
      // Vuelve a la portada sabiendo que vino a anotar: si su cuenta no anota nada, se le dice (no un callejón).
      expect(entrar.getAttribute('href')).toBe('/login?next=%2Fevento%2Flb-open-x%3Fanotar%3D1')
      expect(screen.queryByTestId('portada-no-anotas')).toBeNull()
      // Privacidad: el anónimo no consulta tarjetas ni grupos (no recibe quién anota).
      expect(consultas).not.toContain('rondas_libres')
      // La Ryder en juego trae su marcador al día; en juego la hora de salida ya no se muestra (diseño v26 · 1).
      expect((await screen.findByTestId('portada-marcador-copa')).textContent).toBe('Junior 2 · Senior 1')
      expect(screen.getAllByTestId('portada-marcador-copa')).toHaveLength(1)
      expect(screen.queryByText(/10:30/)).toBeNull()
      // De los grupos solo lee la hora de salida (pública), nunca quién anota.
      expect(columnasDeGrupos).toEqual(['tournament_id, tee_time'])
    })

    it('con sesión y sin rol: «Ver en vivo», sin «Entrar» ni «Anotar» ni panel', async () => {
      enJuego()
      usuario = 'u-mira'
      tarjetasDB = [{ id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' }]
      await renderPortada()
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.queryByTestId('portada-anotar')).toBeNull()
      expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
      expect(screen.queryByTestId('portada-panel')).toBeNull()
      // Espectador con sesión que abre el link normal: no se le habla de anotar.
      expect(screen.queryByTestId('portada-no-anotas')).toBeNull()
    })

    it('iniciados la víspera (prueba en la mesa del 9-dic): anónimo y jugador con sesión que no anota ven «Ver en vivo»', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-09T15:00:00Z'))
      torneos = [{ ...PH, status: 'in_progress' }, { ...RYDER, status: 'in_progress' }]
      for (const quien of [null, 'u-mira']) {
        usuario = quien
        const { unmount } = await renderPortada()
        expect(screen.getAllByTestId('portada-en-vivo').map(v => v.getAttribute('href'))).toEqual(['/torneo/lb-ryder/en-vivo', '/torneo/lb-padre-hijo/en-vivo'])
        expect(screen.queryByTestId('portada-boton')).toBeNull()
        // La pastilla dice que está en juego (la canónica de en_curso), no «Por jugar» ni la hora por la fecha.
        const pastillas = screen.getAllByTestId('portada-pastilla').map(p => p.textContent ?? '')
        expect(pastillas).toHaveLength(2)
        for (const p of pastillas) expect(p).toMatch(/en vivo/i)
        expect(screen.queryByLabelText(/^Sale a las/)).toBeNull()
        unmount()
      }
    })

    it('tocó «¿Anotas? Ingresa», entró y su cuenta no anota nada: se le dice, con qué cuenta entró y «Revisar de nuevo»', async () => {
      enJuego()
      usuario = 'u-mira'
      tarjetasDB = [{ id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' }]
      await renderPortada('lb-open-x', { anotar: '1' })
      const aviso = screen.getByTestId('portada-no-anotas')
      expect(aviso.getAttribute('role')).toBe('status')
      expect(aviso.textContent).toContain('Con esta cuenta no anotas ningún grupo.')
      expect(aviso.textContent).toContain('Entraste como u-mira@club.cl. Pídele al organizador que te deje de anotador de tu grupo.')
      // Recarga de verdad con el mismo parámetro: cuando el organizador lo asigne, este toque lo deja en su tarjeta.
      const revisar = screen.getByTestId('portada-revisar-de-nuevo')
      expect(revisar.tagName).toBe('A')
      expect(revisar.getAttribute('href')).toBe('/evento/lb-open-x?anotar=1')
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
    })

    it('tocó «¿Anotas? Ingresa» mientras se juega el Ryder y el Padre-Hijo aún no se inicia: «todavía», no «no anotas»', async () => {
      enJuego()
      torneos = [{ ...PH, status: 'open' }, { ...RYDER, status: 'in_progress' }]
      usuario = 'u-mira'
      tarjetasDB = [{ id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' }]
      await renderPortada('lb-open-x', { anotar: '1' })
      expect(screen.queryByTestId('portada-no-anotas')).toBeNull()
      const aviso = screen.getByTestId('portada-todavia-no-anotas')
      expect(aviso.textContent).toContain('Todavía no tienes una tarjeta para anotar.')
      expect(aviso.textContent).toContain('Si anotas en Padre-Hijo, tu tarjeta aparece cuando el organizador lo inicie.')
      // Si anota el Ryder (ya en juego) con otra cuenta o sin asignar: se le dice que vaya donde el organizador.
      // Nombre corto en el evento (no «Ryder Junior vs Senior») y lo urgente primero.
      expect(aviso.textContent).toContain('Si anotas en Ryder, pídele al organizador que te deje de anotador de tu grupo.')
      expect(aviso.textContent!.indexOf('Si anotas en Ryder')).toBeLessThan(aviso.textContent!.indexOf('Si anotas en Padre-Hijo'))
      expect(screen.getByTestId('portada-revisar-de-nuevo').getAttribute('href')).toBe('/evento/lb-open-x?anotar=1')
    })

    it('el organizador que entra por «¿Anotas? Ingresa» y no anota: sin aviso (tiene su panel)', async () => {
      enJuego()
      esOrganizador = true
      usuario = 'u1'
      await renderPortada('lb-open-x', { anotar: '1' })
      expect(screen.getAllByTestId('portada-panel')).toHaveLength(2)
      expect(screen.queryByTestId('portada-no-anotas')).toBeNull()
      expect(screen.queryByTestId('portada-todavia-no-anotas')).toBeNull()
    })

    it('vuelve de «¿Anotas? Ingresa» y sí anota una pantalla: directo a su tarjeta, sin aviso', async () => {
      enJuego()
      usuario = 'u-anota'
      tarjetasDB = [{ id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' }]
      await expect(renderPortada('lb-open-x', { anotar: '1' })).rejects.toThrow('NEXT_REDIRECT /ronda-libre/ABC123/score-grupo')
    })

    it('?anotar=1 sin sesión (link reenviado) o sin poder leer sus tarjetas: no se afirma que no anota', async () => {
      enJuego()
      await renderPortada('lb-open-x', { anotar: '1' })
      expect(screen.queryByTestId('portada-no-anotas')).toBeNull()
      expect(screen.getByTestId('portada-entrar-para-anotar')).toBeTruthy()
      cleanup()
      usuario = 'u-anota'
      fallaTarjetas = true
      await renderPortada('lb-open-x', { anotar: '1' })
      expect(screen.queryByTestId('portada-no-anotas')).toBeNull()
      expect(screen.getByTestId('portada-sin-lectura')).toBeTruthy()
      // «Reintentar» conserva que vino a anotar: si al releer no anota nada, se le dice.
      expect(screen.getByTestId('portada-reintentar').getAttribute('href')).toBe('/evento/lb-open-x?anotar=1')
    })

    it('anotador con UNA pantalla en curso: el link lo deja directo en su tarjeta, sin tocar nada', async () => {
      enJuego()
      usuario = 'u-anota'
      tarjetasDB = [
        { id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' },
        { id: 'r2', codigo: 'ZZZ999', admin_user_id: 'u-otro', torneoSlug: 'lb-padre-hijo', grupo: 'Salida 1' },
      ]
      await expect(renderPortada()).rejects.toThrow('NEXT_REDIRECT /ronda-libre/ABC123/score-grupo')
    })

    it('anotador: con ?portada=1 (el organizador la revisa) ve la portada con «Anotar Match 2», solo en su torneo', async () => {
      enJuego()
      usuario = 'u-anota'
      tarjetasDB = [
        { id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' },
        { id: 'r2', codigo: 'ZZZ999', admin_user_id: 'u-otro', torneoSlug: 'lb-padre-hijo', grupo: 'Salida 1' },
        { id: 'r3', codigo: 'OTRO01', admin_user_id: 'u-anota', torneoSlug: 'otro-torneo', grupo: 'Grupo 1' },
      ]
      await renderPortada('lb-open-x', { portada: '1' })
      const anotar = screen.getAllByTestId('portada-anotar')
      expect(anotar).toHaveLength(1)
      expect(anotar[0].textContent).toBe('Anotar Match 2')
      expect(anotar[0].getAttribute('href')).toBe('/ronda-libre/ABC123/score-grupo')
      expect(anotar[0].closest('section')?.getAttribute('aria-label')).toBe('Ryder Junior vs Senior')
      // «Anotar» va bajo la tarjeta, nunca dentro del enlace al en vivo (un enlace dentro de otro no es válido).
      expect(anotar[0].closest('[data-testid="portada-en-vivo"]')).toBeNull()
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
    })

    it('anotador en los dos torneos: un «Anotar» en cada tarjeta, el de su torneo', async () => {
      enJuego()
      usuario = 'u-anota'
      tarjetasDB = [
        { id: 'r1', codigo: 'ABC123', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 2' },
        { id: 'r2', codigo: 'PH0004', admin_user_id: 'u-anota', torneoSlug: 'lb-padre-hijo', grupo: 'Salida 4' },
      ]
      await renderPortada()
      const anotar = screen.getAllByTestId('portada-anotar')
      expect(anotar.map(a => [a.closest('section')?.getAttribute('aria-label'), a.textContent, a.getAttribute('href')])).toEqual([
        ['Ryder Junior vs Senior', 'Anotar Match 2', '/ronda-libre/ABC123/score-grupo'],
        ['Padre-Hijo', 'Anotar Salida 4', '/ronda-libre/PH0004/score-grupo'],
      ])
    })

    it('anotador de una salida: un botón por pantalla del scorer («Anotar Match 3 y 4» a la primera); la suelta sigue igual', async () => {
      enJuego()
      usuario = 'u-anota'
      tarjetasDB = [
        { id: 'r4', codigo: 'MATCH4', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 4', tee: '08:30', orden: 4 },
        { id: 'r3', codigo: 'MATCH3', admin_user_id: 'u-anota', torneoSlug: 'lb-ryder', grupo: 'Match 3', tee: '08:30', orden: 3 },
        { id: 'r1', codigo: 'PH0001', admin_user_id: 'u-anota', torneoSlug: 'lb-padre-hijo', grupo: 'P1 Lamarca', tee: '08:10', orden: 1 },
        { id: 'r2', codigo: 'PH0002', admin_user_id: 'u-anota', torneoSlug: 'lb-padre-hijo', grupo: 'P2 Undurraga', tee: '08:10', orden: 2 },
        { id: 'r5', codigo: 'PH0005', admin_user_id: 'u-anota', torneoSlug: 'lb-padre-hijo', grupo: 'P5 Ross', tee: '08:30', orden: 5 },
      ]
      await renderPortada()
      const anotar = screen.getAllByTestId('portada-anotar')
      expect(anotar.map(a => [a.closest('section')?.getAttribute('aria-label'), a.textContent, a.getAttribute('href')])).toEqual([
        ['Ryder Junior vs Senior', 'Anotar Match 3 y 4', '/ronda-libre/MATCH3/score-grupo'],
        ['Padre-Hijo', 'Anotar P1 Lamarca y P2 Undurraga', '/ronda-libre/PH0001/score-grupo'],
        ['Padre-Hijo', 'Anotar P5 Ross', '/ronda-libre/PH0005/score-grupo'],
      ])
    })

    it('Auth caído (error pasajero): portada de espectador con aviso y «Reintentar», sin «Entrar»', async () => {
      enJuego()
      usuario = 'u-anota'
      errorAuth = { name: 'AuthRetryableFetchError', status: 503 }
      await renderPortada()
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.getByTestId('portada-reintentar')).toBeTruthy()
      expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
      expect(consultas).not.toContain('rondas_libres')
    })

    it('getUser rechaza (excepción): portada de espectador con aviso, sin «Entrar», y se registra', async () => {
      enJuego()
      usuario = 'u-anota'
      getUserRechaza = true
      await renderPortada()
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.getByTestId('portada-reintentar')).toBeTruthy()
      expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'evento.portada.get_user' }))
    })

    it('sin cookie (AuthSessionMissingError): anónimo normal, sin aviso', async () => {
      enJuego()
      errorAuth = { name: 'AuthSessionMissingError', status: 400 }
      await renderPortada()
      expect(screen.queryByTestId('portada-sin-lectura')).toBeNull()
      expect(screen.getByTestId('portada-entrar-para-anotar')).toBeTruthy()
    })

    it('organizador: «Ver en vivo» y «Panel de <torneo>» en cada torneo', async () => {
      enJuego()
      usuario = 'u1'
      await renderPortada()
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.getAllByTestId('portada-panel')).toHaveLength(2)
    })

    it('an admin of one tournament sees its panel button only', async () => {
      enJuego()
      usuario = 'u-admin'
      accesoAlPanel = { 'u-admin': ['t1'] }
      await renderPortada()
      expect(screen.getAllByTestId('portada-panel').map(p => p.textContent)).toEqual(['Panel de Ryder Junior vs Senior'])
    })

    it('si no se puede leer si anota: la portada sale igual, avisa y registra el error', async () => {
      enJuego()
      usuario = 'u-anota'
      fallaTarjetas = true
      await renderPortada()
      expect(screen.getAllByTestId('portada-en-vivo')).toHaveLength(2)
      expect(screen.getByTestId('portada-sin-lectura').textContent).toContain('No pudimos revisar si anotas un grupo.')
      const reintentar = screen.getByTestId('portada-reintentar')
      expect(reintentar.textContent).toBe('Reintentar')
      expect(reintentar.getAttribute('href')).toBe('/evento/lb-open-x')
      expect(captureError).toHaveBeenCalledTimes(1)
    })

    it('terminado: cada tarjeta lleva a su resultado (el en vivo final), sin «Ver en vivo» ni «Entrar»', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-20T15:00:00Z'))
      torneos = [{ ...PH, status: 'closed' }, { ...RYDER, status: 'closed' }]
      await renderPortada()
      const resultados = screen.getAllByTestId('portada-resultado')
      expect(resultados.map(a => a.getAttribute('href')).sort()).toEqual([`/torneo/${PH.slug}/en-vivo`, `/torneo/${RYDER.slug}/en-vivo`].sort())
      expect(screen.queryByTestId('portada-boton')).toBeNull()
      expect(screen.queryByTestId('portada-en-vivo')).toBeNull()
      expect(screen.queryByTestId('portada-entrar-para-anotar')).toBeNull()
    })
  })

  it('desvinculado (sin fila) o slug inexistente: 404', async () => {
    fila = null
    await expect(renderPortada()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(await generateMetadata({ params: Promise.resolve({ slug: 'nada' }) })).toEqual({ title: 'Golfers+' })
  })

  it('metadata para el preview de WhatsApp', async () => {
    const m = await generateMetadata({ params: Promise.resolve({ slug: 'lb-open-x' }) })
    expect(m.title).toBe('LB Open — Golfers+')
    // Nombres cortos de la portada: la copa sin «Junior vs Senior» (ya está en el marcador).
    expect(m.description).toBe('Ryder y Padre-Hijo. Sigue el marcador en vivo.')
    // Tarjeta grande: la imagen 1200×630 la ponen opengraph-image y twitter-image.
    expect((m.twitter as { card?: string }).card).toBe('summary_large_image')
  })

  it('metadata: los nombres cortos de la portada, sin el nombre del evento repetido', async () => {
    torneos = [{ ...PH, name: 'LB Open — Padre-Hijo' }, { ...RYDER, name: 'LB Open — Ryder' }]
    const m = await generateMetadata({ params: Promise.resolve({ slug: 'lb-open-x' }) })
    expect(m.description).toBe('Ryder y Padre-Hijo. Sigue el marcador en vivo.')
  })
})
