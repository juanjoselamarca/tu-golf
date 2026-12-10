/**
 * Slug de torneo: el generador y el validador de las rutas del en vivo deben
 * hablar el mismo alfabeto. Si el generador produce un slug que el validador
 * rechaza, /torneo/<slug>/en-vivo, /live y /neto dan 404 en pleno torneo.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  baseDelSlug,
  esSlugRepetido,
  genTournamentSlug,
  insertarConSlugLimpio,
  slugsCandidatos,
  SLUGS_RESERVADOS,
} from './slug-torneo'
import { SLUG_TORNEO_VALIDO } from './en-vivo-servidor'

const AHORA = Date.UTC(2026, 10, 28, 12, 0, 0)
const TS = AHORA.toString(36)

describe('genTournamentSlug ↔ SLUG_TORNEO_VALIDO', () => {
  it.each([
    'Copa Verano',
    '🏆 Copa',
    ' Copa',
    '🏆🏆',
    '-Copa',
    '¡ Copa!',
    'Copa -',
    '',
    '   ',
    'Ñandú Club de Golf — Abierto Otoño 2026',
    'x'.repeat(300),
    'a '.repeat(200),
    'İstanbul Open',
    'Copa\u00a0Verano',
    'Copa\tVerano\nFinal',
    'Copa_Verano',
    'Copa.2026',
  ])('«%s» genera un slug que las rutas del en vivo aceptan', (nombre) => {
    const slug = genTournamentSlug(nombre, AHORA)
    expect(slug).toMatch(SLUG_TORNEO_VALIDO)
    expect(slug.length).toBeGreaterThan(0)
    expect(slug.length).toBeLessThanOrEqual(120)
  })

  it('no deja guiones al inicio ni al final, ni dobles', () => {
    for (const nombre of ['🏆 Copa Verano', ' Copa', '¡ Copa!', '-Copa-', 'Copa -', 'x'.repeat(49) + ' y']) {
      const slug = genTournamentSlug(nombre, AHORA)
      expect(slug, nombre).not.toMatch(/^-|-$|--/)
    }
  })

  it('con un nombre sin letras ni dígitos queda solo el sufijo temporal', () => {
    expect(genTournamentSlug('🏆🏆', AHORA)).toBe(TS)
    expect(genTournamentSlug('', AHORA)).toBe(TS)
  })

  it('el caso normal no cambia', () => {
    expect(genTournamentSlug('Copa Verano', AHORA)).toBe(`copa-verano-${TS}`)
    expect(genTournamentSlug('🏆 Copa Verano', AHORA)).toBe(`copa-verano-${TS}`)
  })
})

describe('SLUG_TORNEO_VALIDO', () => {
  it('acepta slugs ya existentes que empiezan con guion (generados antes del 24-nov-2026)', () => {
    expect(SLUG_TORNEO_VALIDO.test(`-copa-verano-${TS}`)).toBe(true)
    expect(SLUG_TORNEO_VALIDO.test(`-${TS}`)).toBe(true)
  })

  it.each(['copa#x', 'copa?next=/x', 'Copa-Verano', 'copa%2F..', 'copa/x', '', 'a'.repeat(121)])('rechaza «%s»', (slug) => {
    expect(SLUG_TORNEO_VALIDO.test(slug)).toBe(false)
  })
})

/** Error real de PostgREST al chocar con el índice único del slug. */
const SLUG_TOMADO = { code: '23505', message: 'duplicate key value violates unique constraint "tournaments_slug_key"', details: null }

describe('slug limpio (inbox 160688eb)', () => {
  it('el nombre libre sale limpio, sin sufijo aleatorio', async () => {
    const intentos: string[] = []
    const { slug } = await insertarConSlugLimpio('LB RYDER CUP 2026', async (s) => (intentos.push(s), { error: null }), AHORA)
    expect(slug).toBe('lb-ryder-cup-2026')
    expect(intentos).toEqual(['lb-ryder-cup-2026'])
  })

  it('el nombre tomado se desambigua con el sufijo temporal', async () => {
    const intentos: string[] = []
    const { slug, resultado } = await insertarConSlugLimpio(
      'LB Ryder Cup 2026',
      async (s) => (intentos.push(s), { error: intentos.length === 1 ? SLUG_TOMADO : null }),
      AHORA,
    )
    expect(slug).toBe(`lb-ryder-cup-2026-${TS}`)
    expect(intentos).toEqual(['lb-ryder-cup-2026', `lb-ryder-cup-2026-${TS}`])
    expect(resultado.error).toBeNull()
  })

  it('el evento (torneos_dos_formatos) también se desambigua', async () => {
    const tomado = { ...SLUG_TOMADO, message: 'duplicate key value violates unique constraint "torneos_dos_formatos_slug_key"' }
    const { slug } = await insertarConSlugLimpio('LB Open', async (s) => ({ error: s === 'lb-open' ? tomado : null }), AHORA)
    expect(slug).toBe(`lb-open-${TS}`)
  })

  it('acentos y ñ: se quitan las tildes y la ñ queda como n', () => {
    expect(baseDelSlug('Ñandú Club — Abierto Otoño 2026')).toBe('nandu-club-abierto-otono-2026')
    expect(slugsCandidatos('Copa Peñalolén', AHORA)).toEqual(['copa-penalolen', `copa-penalolen-${TS}`])
  })

  it('otro 23505 (id de un reintento, código) no se reintenta con otro slug: se devuelve tal cual', async () => {
    const pkey = { code: '23505', message: 'duplicate key value violates unique constraint "tournaments_pkey"', details: null }
    const intentos: string[] = []
    const { resultado } = await insertarConSlugLimpio('Copa', async (s) => (intentos.push(s), { error: pkey }), AHORA)
    expect(intentos).toEqual(['copa'])
    expect(resultado.error).toBe(pkey)
    expect(esSlugRepetido(pkey)).toBe(false)
    expect(esSlugRepetido({ code: '23514', message: 'tournaments_slug_key' })).toBe(false)
    expect(esSlugRepetido(null)).toBe(false)
  })

  it('si también choca el desambiguado, devuelve ese error (no inventa un tercero)', async () => {
    const intentos: string[] = []
    const { resultado } = await insertarConSlugLimpio('Copa', async (s) => (intentos.push(s), { error: SLUG_TOMADO }), AHORA)
    expect(intentos).toHaveLength(2)
    expect(resultado.error).toBe(SLUG_TOMADO)
  })

  it('un nombre sin letras ni dígitos va directo al sufijo', () => {
    expect(slugsCandidatos('🏆🏆', AHORA)).toEqual([TS])
  })

  it('un slug reservado por una ruta fija nunca sale limpio', () => {
    expect(slugsCandidatos('Unirme', AHORA)).toEqual([`unirme-${TS}`])
  })

  it('cada candidato cumple SLUG_TORNEO_VALIDO y el CHECK del evento', () => {
    for (const nombre of ['LB RYDER CUP 2026', 'Ñandú', '🏆 Copa', 'x'.repeat(300)]) {
      for (const s of slugsCandidatos(nombre, AHORA)) {
        expect(s).toMatch(SLUG_TORNEO_VALIDO)
        expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
        expect(s.length).toBeLessThanOrEqual(90)
      }
    }
  })

  it('SLUGS_RESERVADOS cubre toda carpeta fija hermana de un [slug] de torneo o evento en src/app', () => {
    // `[slug]` que NO son de torneo ni evento (otro espacio de nombres): se excluyen a mano, con su motivo.
    const AJENOS = new Set(['src/app/api/admin/cerebro/sources']) // slug de una fuente del cerebro
    const padres: string[] = []
    const recorrer = (dir: string) => {
      const hijos = readdirSync(join(process.cwd(), dir), { withFileTypes: true }).filter((d) => d.isDirectory())
      if (hijos.some((d) => d.name === '[slug]')) padres.push(dir)
      for (const h of hijos) recorrer(`${dir}/${h.name}`)
    }
    recorrer('src/app')
    const deTorneo = padres.filter((p) => !AJENOS.has(p))
    // Lista EXACTA: un `[slug]` nuevo en cualquier parte obliga a clasificarlo (de torneo/evento o en AJENOS). Un segmento
    // dinámico con otro nombre (`[torneo]`, `[evento]`) que lleve slug se debe nombrar `[slug]` para quedar cubierto acá.
    // Archivos de metadata (`opengraph-image.tsx`, `icon.tsx`) sueltos en estas carpetas también crean ruta: no los hay.
    expect([...deTorneo].sort()).toEqual(['src/app/api/eventos', 'src/app/api/gwi/torneo', 'src/app/api/torneo', 'src/app/api/torneos', 'src/app/evento', 'src/app/organizador', 'src/app/organizador/evento', 'src/app/torneo'])
    for (const ruta of deTorneo) {
      // Un grupo de rutas `(x)` no agrega segmento: sus hijos son hermanos de `[slug]` y se aplanan.
      const listar = (dir: string): string[] => readdirSync(join(process.cwd(), dir), { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('[') && !d.name.startsWith('_'))
        .flatMap((d) => (d.name.startsWith('(') ? listar(`${dir}/${d.name}`) : [d.name]))
      const fijas = listar(ruta)
      for (const f of fijas) expect(SLUGS_RESERVADOS.has(f), `${ruta}/${f}`).toBe(true)
    }
  })

  it.each(['Nuevo', 'Evento', 'Draft', 'Unirme'])('«%s» nunca sale limpio (ruta fija)', (nombre) => {
    expect(slugsCandidatos(nombre, AHORA)).toEqual([`${nombre.toLowerCase()}-${TS}`])
  })
})
