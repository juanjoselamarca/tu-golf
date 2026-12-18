/**
 * Toda columna que el código lee de `ronda_libre_jugadores` con el cliente de SESIÓN (authenticated) tiene que estar en
 * el GRANT SELECT de authenticated de `supabase/schema.sql`. Una columna privada (`perfil_sugerido_id`,
 * `telefono_invitado`…) leída por sesión no falla en tsc ni en los tests con mocks: falla en prod con «permission
 * denied» y tumba la pantalla entera (vuelta 5 del rojo solo de damas, 18-dic-2026: la edición de Skins pidió
 * `perfil_sugerido_id` con sesión y toda edición habría fallado).
 *
 * Lo que lee con service role (cliente admin) va en LECTORES_CON_SERVICE_ROLE: el archivo Y el select exacto, con el
 * motivo (por archivo no alcanza: el mismo archivo puede leer también por sesión). El archivo tiene que usar el
 * cliente admin.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(process.cwd(), 'src')
const SCHEMA = path.resolve(process.cwd(), 'supabase', 'schema.sql')

/** Lecturas con service role de columnas privadas: `archivo (relativo a src/) :: select exacto` → motivo. */
const LECTORES_CON_SERVICE_ROLE: Readonly<Record<string, string>> = {
  'app/api/admin/rondas-libres/[id]/route.ts :: *, profiles:user_id(id, name, email)': 'panel admin, createAdminClient',
  'app/api/admin/users/[id]/route.ts :: *': 'panel admin, createAdminClient',
  'lib/data/skins-editar.ts :: id, perfil_sugerido_id': 'editar el Skins: el género al heredar el tee, con el cliente admin de la ruta',
  'lib/data/skins-editar.ts :: id, is_guest, telefono_invitado, nombre_invitado': 'editar el Skins: conservar datos de invitado, cliente admin',
}
const clave = (l: { archivo: string; select: string }) => `${l.archivo} :: ${l.select}`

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

const SELECT = /from\(\s*['"]ronda_libre_jugadores['"]\s*\)\s*\.select\(\s*([`'"])([^`'"]*)\1/g

function lecturas(): Array<{ archivo: string; select: string }> {
  return archivos(SRC).flatMap(p => {
    const texto = readFileSync(p, 'utf8')
    const archivo = path.relative(SRC, p).split(path.sep).join('/')
    return [...texto.matchAll(SELECT)].map(m => ({ archivo, select: m[2] }))
  })
}

describe('ronda_libre_jugadores: lo que lee la sesión está en el GRANT de authenticated', () => {
  const permitidas = columnasDeAuthenticated()
  const todas = lecturas()

  it('encuentra las lecturas (el detector no pasa en vacío)', () => {
    expect(todas.length).toBeGreaterThanOrEqual(15)
    expect(permitidas.has('user_id')).toBe(true)
    expect(permitidas.has('perfil_sugerido_id')).toBe(false)
  })

  it('separa columnas, alias y embebidos (guardia del parser)', () => {
    expect(columnasDelSelect('id, user_id, profiles:user_id(id, name), jugador:nombre')).toEqual(['id', 'user_id', 'nombre'])
    expect(columnasDelSelect('*')).toEqual(['*'])
  })

  it('ninguna lectura por sesión pide una columna fuera del GRANT (ni `*`)', () => {
    const malas = todas
      .filter(l => !(clave(l) in LECTORES_CON_SERVICE_ROLE))
      .flatMap(l => columnasDelSelect(l.select).filter(c => !permitidas.has(c)).map(c => `${l.archivo}: ${c}`))
    expect(malas).toEqual([])
  })

  it('los lectores con service role de verdad usan el cliente admin', () => {
    const vistas = new Set(todas.map(clave))
    for (const c of Object.keys(LECTORES_CON_SERVICE_ROLE)) {
      expect(vistas.has(c), `${c} ya no existe: sácala de la lista`).toBe(true)
      const archivo = c.split(' :: ')[0]
      const texto = readFileSync(path.join(SRC, archivo), 'utf8')
      expect(/createAdminClient|\badmin\b/.test(texto), archivo).toBe(true)
    }
  })
})
