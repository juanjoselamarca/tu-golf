/**
 * Toda columna que el código lee de `ronda_libre_jugadores` con el cliente de SESIÓN (authenticated) tiene que estar en
 * el GRANT SELECT de authenticated de `supabase/schema.sql`. Una columna privada (`perfil_sugerido_id`,
 * `telefono_invitado`, `updated_at`…) leída por sesión no falla en tsc ni en los tests con mocks: falla en prod con
 * «permission denied» y tumba la pantalla entera (vuelta 5 del rojo solo de damas, 18-dic-2026: la edición de Skins
 * pidió `perfil_sugerido_id` con sesión y toda edición habría fallado).
 *
 * QUÉ CUBRE (en src/, sin tests ni comentarios):
 *   - `.from('ronda_libre_jugadores').select('<literal>')`: las columnas de primer nivel del select.
 *   - Cualquier `ronda_libre_jugadores(…)` embebido dentro de CUALQUIER literal del archivo ('…', "…" o `…`), con alias
 *     (`jugadores_fuera:ronda_libre_jugadores(…)`) o hint (`ronda_libre_jugadores!inner(…)`): cubre los selects
 *     escritos en línea y las constantes que se arman aparte (COLUMNAS_RONDA_SCORER y compañía).
 * QUÉ NO CUBRE: un select cuyas columnas se arman en tiempo de ejecución (variable o `${…}` que no sea un literal con
 * el embebido escrito), ni un `.from(variable)`. Hoy no hay ninguno sobre esta tabla.
 *
 * Lo que lee con service role va en LECTORES_CON_SERVICE_ROLE: archivo Y columnas exactas, con el motivo (por archivo
 * no alcanza: el mismo archivo puede leer también por sesión). Además, el `.from(` del que cuelga esa lectura tiene que
 * estar encadenado a un cliente cuyo identificador contenga `admin` o `svc` (`admin.from(…)`, `svc\n.from(…)`,
 * `createAdminClient().from(…)`). Límite: se mira el identificador, no su tipo; un cliente de sesión llamado `admin`
 * pasaría.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(process.cwd(), 'src')
const SCHEMA = path.resolve(process.cwd(), 'supabase', 'schema.sql')

/** Lecturas con service role de columnas privadas: `archivo (relativo a src/) :: columnas exactas` → motivo. */
const LECTORES_CON_SERVICE_ROLE: Readonly<Record<string, string>> = {
  'app/api/admin/rondas-libres/[id]/route.ts :: *, profiles:user_id(id, name, email)': 'panel admin, createAdminClient',
  'app/api/admin/users/[id]/route.ts :: *': 'panel admin, createAdminClient',
  'lib/data/skins-editar.ts :: id, perfil_sugerido_id': 'editar el Skins: el género al heredar el tee, con el cliente admin de la ruta',
  'lib/data/skins-editar.ts :: id, is_guest, telefono_invitado, nombre_invitado': 'editar el Skins: conservar datos de invitado, cliente admin',
  'lib/data/tournaments/actividad-de-salidas.ts :: id, scores, updated_at': 'actividad de salidas del organizador, service role (svc)',
}

interface Lectura { archivo: string; columnas: string; cliente: string | null }
const clave = (l: Pick<Lectura, 'archivo' | 'columnas'>) => `${l.archivo} :: ${l.columnas}`

function columnasDeAuthenticated(): Set<string> {
  const schema = readFileSync(SCHEMA, 'utf8')
  const m = schema.match(/grant SELECT \(([^)]*)\) on table public\."ronda_libre_jugadores" to authenticated;/)
  if (!m) throw new Error('schema.sql: no está el GRANT SELECT (…) de ronda_libre_jugadores a authenticated')
  return new Set(m[1].split(',').map(c => c.trim().replace(/"/g, '')))
}

function archivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : archivos(p)
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.|\.spec\./.test(e.name) ? [p] : []
  })
}

/** Columnas de primer nivel de un select de PostgREST (sin las relaciones embebidas; `alias:col` → col). */
function columnasDelSelect(select: string): string[] {
  const cols: string[] = []
  let nivel = 0
  let actual = ''
  for (const ch of select) {
    if (ch === '(') nivel++
    if (ch === ')') nivel--
    if (ch === ',' && nivel === 0) { cols.push(actual); actual = ''; continue }
    actual += ch
  }
  cols.push(actual)
  return cols
    .map(c => c.trim())
    .filter(c => c && !c.includes('('))
    .map(c => (c.includes(':') ? c.split(':')[1] : c).replace(/::\w+$/, '').trim())
}

/** Sin comentarios de bloque ni líneas de comentario (un `ronda_libre_jugadores(...)` en un comentario no es lectura). */
function sinComentarios(texto: string): string {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
    .split('\n')
    .map(l => (/^\s*\/\//.test(l) ? '' : l))
    .join('\n')
}

/** El cliente del `.from(` más cercano antes de `pos` (identificador, o `createAdminClient()`). */
function clienteAntesDe(texto: string, pos: number): string | null {
  const antes = texto.slice(Math.max(0, pos - 600), pos)
  const froms = [...antes.matchAll(/(\w+)(\(\))?\s*\.from\(/g)]
  const ultimo = froms[froms.length - 1]
  return ultimo ? ultimo[1] + (ultimo[2] ?? '') : null
}

const SELECT_DIRECTO = /from\(\s*['"]ronda_libre_jugadores['"]\s*\)\s*\.select\(\s*([`'"])([^`'"]*)\1/g
const LITERAL = /'[^'\n]*'|"[^"\n]*"|`[^`]*`/g
const EMBEBIDO = /(?:\w+:)?ronda_libre_jugadores(?:!\w+)?\(([^)]*)\)/g

function lecturasDe(archivo: string, texto: string): Lectura[] {
  const limpio = sinComentarios(texto)
  const directas = [...limpio.matchAll(SELECT_DIRECTO)].map(m => ({ archivo, columnas: m[2], cliente: clienteAntesDe(limpio, m.index! + m[0].length) }))
  const embebidas = [...limpio.matchAll(LITERAL)].flatMap(lit =>
    [...lit[0].matchAll(EMBEBIDO)].map(m => ({ archivo, columnas: m[1], cliente: clienteAntesDe(limpio, lit.index!) })),
  )
  return [...directas, ...embebidas]
}

function lecturas(): Lectura[] {
  return archivos(SRC).flatMap(p => lecturasDe(path.relative(SRC, p).split(path.sep).join('/'), readFileSync(p, 'utf8')))
}

function malas(todas: Lectura[], permitidas: Set<string>): string[] {
  return todas
    .filter(l => !(clave(l) in LECTORES_CON_SERVICE_ROLE))
    .flatMap(l => columnasDelSelect(l.columnas).filter(c => !permitidas.has(c)).map(c => `${l.archivo}: ${c}`))
}

describe('ronda_libre_jugadores: lo que lee la sesión está en el GRANT de authenticated', () => {
  const permitidas = columnasDeAuthenticated()
  const todas = lecturas()

  it('encuentra las lecturas directas y las embebidas (el detector no pasa en vacío)', () => {
    expect(todas.length).toBeGreaterThanOrEqual(30)
    expect(todas.some(l => l.archivo === 'lib/data/ronda-libre-scorer.ts')).toBe(true)
    expect(permitidas.has('user_id')).toBe(true)
    expect(permitidas.has('perfil_sugerido_id')).toBe(false)
  })

  it('guardias del parser: columnas, alias, embebidos, comentarios y cliente', () => {
    expect(columnasDelSelect('id, user_id, profiles:user_id(id, name), jugador:nombre')).toEqual(['id', 'user_id', 'nombre'])
    expect(columnasDelSelect('*')).toEqual(['*'])
    const codigo = [
      '// ronda_libre_jugadores(...) en un comentario no cuenta',
      "export const COLUMNAS = 'id, jugadores_fuera:ronda_libre_jugadores!inner(id, perfil_sugerido_id)'",
      "const { data } = await svc",
      "  .from('tournament_groups').select('id, rondas_libres(ronda_libre_jugadores(id, updated_at))')",
    ].join('\n')
    expect(lecturasDe('x.ts', codigo).map(l => [l.columnas, l.cliente])).toEqual([
      ['id, perfil_sugerido_id', null],
      ['id, updated_at', 'svc'],
    ])
    expect(malas(lecturasDe('x.ts', codigo), permitidas)).toEqual(['x.ts: perfil_sugerido_id', 'x.ts: updated_at'])
  })

  it('caza una columna privada agregada al embebido de COLUMNAS_RONDA_SCORER', () => {
    const archivo = 'lib/data/ronda-libre-scorer.ts'
    const texto = readFileSync(path.join(SRC, archivo), 'utf8')
    expect(malas(lecturasDe(archivo, texto), permitidas)).toEqual([])
    const conPrivada = texto.replace('ronda_libre_jugadores(id, nombre,', 'ronda_libre_jugadores(id, perfil_sugerido_id, nombre,')
    expect(conPrivada).not.toBe(texto)
    expect(malas(lecturasDe(archivo, conPrivada), permitidas)).toContain(`${archivo}: perfil_sugerido_id`)
  })

  it('ninguna lectura por sesión pide una columna fuera del GRANT (ni `*`)', () => {
    expect(malas(todas, permitidas)).toEqual([])
  })

  it('cada lectura de la lista blanca existe y cuelga de un cliente admin o svc', () => {
    for (const c of Object.keys(LECTORES_CON_SERVICE_ROLE)) {
      const deEsa = todas.filter(l => clave(l) === c)
      expect(deEsa.length, `${c} ya no existe: sácala de la lista`).toBeGreaterThan(0)
      for (const l of deEsa) expect(l.cliente ?? '', `${c}: el cliente no es admin/svc`).toMatch(/admin|svc/i)
    }
  })
})
