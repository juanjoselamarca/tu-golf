/**
 * `ronda_libre_jugadores.perfil_sugerido_id` es SOLO una referencia: el perfil que el creador eligió
 * para un rival. No puede dar ninguno de los poderes que da `user_id` (anotar la ronda, avisos push,
 * índice desde el perfil, historial, calcular_indice_golfers). #581 dejó el user_id de los rivales en
 * null justamente porque el creador podía meter la ronda en la cuenta de cualquier usuario.
 *
 * Este test congela que en el schema la columna vive solo en su migración, sin policy, función ni
 * grant que la lea, salvo la anonimización de eliminar_cuenta. Y que ningún objeto la expone sin
 * nombrarla (función que devuelve la fila entera, row_to_json(alias), alias.*, SELECT *, vistas).
 * Si una migración futura la necesita, se edita esto a conciencia (y pasa por revisión de zona crítica).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BASELINE,
  functionDefinition,
  migrationFiles,
  readMigration,
  sqlStatements,
  stripSqlComments,
} from '@/__tests__/helpers/migration-sql'

const COLUMNA = 'perfil_sugerido_id'
const MIGRACION = '20261026120000_ronda_libre_jugadores_perfil_sugerido.sql'
/**
 * Redefine eliminar_cuenta SOLO para mover el UPDATE del marcador designado antes de las tarjetas (orden ronda →
 * jugador, contra un deadlock con el upsert de golpes). La columna aparece únicamente dentro de esa función.
 */
const MIGRACION_ORDEN_LOCKS = '20261118120000_timba_lock_cierre_e_invitados.sql'

/**
 * Redefine eliminar_cuenta SOLO para mover el UPDATE de players antes de las tarjetas (orden players → tarjeta, el de
 * editar_handicap_inscrito). Tampoco menciona la columna fuera de esa función.
 */
const MIGRACION_ORDEN_PLAYERS = '20261120100000_eliminar_cuenta_orden_y_estado_obligatorio.sql'
/**
 * Skins congelado (25-nov): quita a authenticated el INSERT/UPDATE de `fuera_del_hoyo` (la X solo por su RPC) con un
 * REVOKE de tabla y devuelve las DEMÁS columnas, perfil_sugerido_id incluida, como ya las tenía por el grant de tabla.
 * La columna aparece únicamente en esos dos GRANT (no gana ningún poder: el mismo INSERT/UPDATE de siempre). Su
 * trigger sobre la tabla solo lee handicap, tees, ronda_id, scores y la X (test de abajo).
 */
const MIGRACION_SKINS_CONGELADO = '20261125140000_skins_congelado_tras_el_primer_golpe.sql'
/**
 * editar_jugadores_skins (solo service_role, la llama PUT /api/ronda-libre/[codigo]/skins/jugadores) ESCRIBE la columna
 * igual que la creación: en el UPDATE (o conserva la que había si el pedido no la trae) y el INSERT de la tarjeta.
 * Nunca la lee para decidir nada.
 */
const MIGRACION_SKINS_EDITAR = '20261126100000_skins_editar_jugadores.sql'
const ESCRITURAS_EN_EDITAR = [
  /perfil_sugerido_id = CASE\s+WHEN [^;]*?WHEN v_j \? 'perfil_sugerido_id' THEN NULLIF\(v_j ->> 'perfil_sugerido_id', ''\)::uuid\s+ELSE perfil_sugerido_id\s+END,/g,
  /\(\s*id, ronda_id, nombre, user_id, perfil_sugerido_id, scores,/g,
  /NULLIF\(v_j ->> 'perfil_sugerido_id', ''\)::uuid, '\{\}'::jsonb,/g,
]
/** Columnas de `create table public."<tabla>"` en schema.sql (el esquema que dejan todas las migraciones). */
function columnasDe(schema: string, tabla: string): string[] {
  const cuerpo = new RegExp(String.raw`create table public\."${tabla}" \(([\s\S]*?)
\);`).exec(schema)?.[1] ?? ''
  return [...cuerpo.matchAll(/^\s+"(\w+)"/gm)].map(m => m[1])
}
const GRANT_DE_COLUMNAS = /^GRANT (INSERT|UPDATE) \(([^)]*)\) ON public\.ronda_libre_jugadores TO authenticated;$/gm
const UPDATE_PLAYERS =
  /UPDATE players\s+SET\s+user_id = NULL, pending_user_id = gen_random_uuid\(\), player_name = c_anonimo\s+WHERE\s+user_id = p_user_id OR pending_user_id = p_user_id;/

/** El UPDATE que esa migración mueve, sin comentarios. */
const UPDATE_MARCADOR =
  /UPDATE rondas_libres\s+SET\s+admin_user_id = NULL, admin_mode = false\s+WHERE\s+admin_user_id = p_user_id\s+AND\s+creador_id IS DISTINCT FROM p_user_id;/

/** De `CREATE OR REPLACE FUNCTION public.eliminar_cuenta(` hasta su `$function$;`, tal cual. */
function eliminarCuenta(sql: string): string {
  const inicio = sql.indexOf('CREATE OR REPLACE FUNCTION public.eliminar_cuenta(')
  expect(inicio, 'eliminar_cuenta definida').toBeGreaterThanOrEqual(0)
  return sql.slice(inicio, sql.indexOf('$function$;', inicio) + '$function$;'.length)
}

type Migracion = { file: string; sql: string }
const realMigrations = (): Migracion[] => migrationFiles().map(file => ({ file, sql: readMigration(file) }))

/** La definición de eliminar_cuenta que queda vigente: la última, con las migraciones ordenadas por nombre. */
function ultimaEliminarCuenta(migraciones: Migracion[]): { file: string; def: string } | undefined {
  return [...migraciones]
    .sort((a, b) => a.file.localeCompare(b.file))
    .flatMap(m => {
      const def = functionDefinition(stripSqlComments(m.sql), 'eliminar_cuenta')
      return def ? [{ file: m.file, def }] : []
    })
    .at(-1)
}

const conservaAnonimizacion = (migraciones: Migracion[]) =>
  ultimaEliminarCuenta(migraciones)?.def.includes('perfil_sugerido_id = p_user_id') ?? false

/** El UPDATE que toda redefinición de eliminar_cuenta posterior al baseline tiene que traer. */
const UPDATE_ANONIMIZACION =
  /UPDATE ronda_libre_jugadores SET nombre = c_anonimo\s+WHERE\s+perfil_sugerido_id = p_user_id AND user_id IS NULL AND pending_user_id IS NULL;/

/** TODAS las definiciones de eliminar_cuenta de un archivo (no solo la última), sin comentarios. */
function definicionesEliminarCuenta(sql: string): string[] {
  const limpio = stripSqlComments(sql)
  const inicios = [...limpio.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:"?public"?\.)?"?eliminar_cuenta"?\s*\(/gi)]
  return inicios.map(m => {
    const siguiente = [...limpio.matchAll(/create\s+(?:or\s+replace\s+)?function\s/gi)].find(n => n.index > m.index)
    return limpio.slice(m.index, siguiente?.index)
  })
}

/**
 * Archivos (fuera del baseline) con alguna definición de eliminar_cuenta sin la anonimización. El
 * workflow aplica con --include-all: una migración de timestamp anterior mergeada después corre
 * DESPUÉS en prod aunque por nombre no sea la "última", así que se exige en todas.
 */
const redefinicionesSinAnonimizar = (migraciones: Migracion[]) =>
  migraciones
    .filter(m => m.file !== BASELINE)
    .filter(m => definicionesEliminarCuenta(m.sql).some(def => !UPDATE_ANONIMIZACION.test(def)))
    .map(m => m.file)

const PERMISOS_ELIMINAR_CUENTA = /^(?:revoke|grant) [^;\n]* on function public\.eliminar_cuenta\(uuid\) [^;\n]*;$/gim
const ANONIMIZACION = /\n\n  -- Tarjetas en que un creador lo eligió como rival \(perfil_sugerido_id\)[^\n]*\n(?:  --[^\n]*\n)*  UPDATE ronda_libre_jugadores SET nombre = c_anonimo\n  WHERE  perfil_sugerido_id = p_user_id AND user_id IS NULL AND pending_user_id IS NULL;\n/

describe('perfil_sugerido_id no da poderes', () => {
  it('solo su propia migración la menciona (ninguna otra policy, función ni grant la lee)', () => {
    const mencionan = migrationFiles().filter(f => stripSqlComments(readMigration(f)).includes(COLUMNA))
    expect(mencionan).toEqual([MIGRACION, MIGRACION_ORDEN_LOCKS, MIGRACION_ORDEN_PLAYERS, MIGRACION_SKINS_CONGELADO, MIGRACION_SKINS_EDITAR])
    const editar = stripSqlComments(readMigration(MIGRACION_SKINS_EDITAR))
    for (const re of ESCRITURAS_EN_EDITAR) expect(editar.match(re), String(re)).toHaveLength(1)
    expect(ESCRITURAS_EN_EDITAR.reduce((sql, re) => sql.replace(re, ''), editar)).not.toContain(COLUMNA)
    const skins = stripSqlComments(readMigration(MIGRACION_SKINS_CONGELADO))
    const grants = [...skins.matchAll(GRANT_DE_COLUMNAS)]
    expect(grants.map(g => g[1])).toEqual(['INSERT', 'UPDATE'])
    expect(skins.replace(GRANT_DE_COLUMNAS, '')).not.toContain(COLUMNA)
    // Devuelve EXACTAMENTE lo que el grant de tabla ya daba, menos fuera_del_hoyo: todas las columnas de la tabla en
    // schema.sql. Una columna nueva sin grant (o una que se cuele con la X) rompe este test, no la app en silencio.
    const columnasDeLaTabla = columnasDe(readFileSync(join(process.cwd(), 'supabase', 'schema.sql'), 'utf8'), 'ronda_libre_jugadores')
    expect(columnasDeLaTabla).toContain('fuera_del_hoyo')
    // Columnas nacidas DESPUÉS del Skins congelado, con su propio GRANT y su motivo (no las devuelve este):
    //   hcp_a_mano, indice_propio (20261230120000): INSERT y SELECT al crear y repetir la ronda; sin UPDATE, la marca
    //   la borra su trigger cuando cambia el handicap.
    const posteriores = new Set(['hcp_a_mano', 'indice_propio'])
    for (const c of posteriores) expect(columnasDeLaTabla, c).toContain(c)
    for (const g of grants) {
      expect(g[2].split(',').map(c => c.trim()).sort(), g[1])
        .toEqual(columnasDeLaTabla.filter(c => c !== 'fuera_del_hoyo' && !posteriores.has(c)).sort())
    }
    for (const f of [MIGRACION_ORDEN_LOCKS, MIGRACION_ORDEN_PLAYERS]) {
      const orden = readMigration(f)
      expect(stripSqlComments(orden.replace(eliminarCuenta(orden), ''))).not.toContain(COLUMNA)
    }
  })

  it('la redefinición de 20261120 solo cambia de lugar el UPDATE de players (antes de tocar tarjetas)', () => {
    const limpia = (def: string) => stripSqlComments(def)
    const antes = limpia(eliminarCuenta(readMigration(MIGRACION_ORDEN_LOCKS)))
    const despues = limpia(eliminarCuenta(readMigration(MIGRACION_ORDEN_PLAYERS)))
    const sinPlayers = (def: string) => def.replace(UPDATE_PLAYERS, '').replace(/\s+/g, ' ')
    expect(antes).toMatch(UPDATE_PLAYERS)
    expect(sinPlayers(despues)).toBe(sinPlayers(antes))
    expect(antes.search(UPDATE_PLAYERS)).toBeGreaterThan(antes.indexOf('UPDATE ronda_libre_jugadores'))
    expect(despues.search(UPDATE_PLAYERS)).toBeLessThan(despues.indexOf('UPDATE ronda_libre_jugadores'))
    // El orden ronda → jugador de 20261118 se mantiene.
    expect(despues.search(UPDATE_MARCADOR)).toBeLessThan(despues.indexOf('UPDATE ronda_libre_jugadores'))
  })

  it('la redefinición de 20261118 solo cambia de lugar el UPDATE del marcador (antes de tocar tarjetas)', () => {
    const limpia = (def: string) => stripSqlComments(def)
    const antes = limpia(eliminarCuenta(readMigration(MIGRACION)))
    const despues = limpia(eliminarCuenta(readMigration(MIGRACION_ORDEN_LOCKS)))
    const sinMarcador = (def: string) => def.replace(UPDATE_MARCADOR, '').replace(/\s+/g, ' ')
    expect(antes).toMatch(UPDATE_MARCADOR)
    expect(sinMarcador(despues)).toBe(sinMarcador(antes))
    expect(despues.search(UPDATE_MARCADOR)).toBeLessThan(despues.indexOf('UPDATE ronda_libre_jugadores'))
  })

  it('su migración solo agrega la columna (privada para la sesión), el comentario, el índice y eliminar_cuenta', () => {
    const migracion = readMigration(MIGRACION)
    const permisos = (sql: string) => stripSqlComments(sql).match(PERMISOS_ELIMINAR_CUENTA) ?? []
    // Los permisos de eliminar_cuenta se redeclaran idénticos a los del baseline (solo service_role).
    expect(permisos(migracion)).toEqual(permisos(readMigration(BASELINE)))
    const resto = stripSqlComments(migracion.replace(eliminarCuenta(migracion), '')).replace(PERMISOS_ELIMINAR_CUENTA, '')
    expect(resto).toMatch(/ADD COLUMN IF NOT EXISTS perfil_sugerido_id uuid NULL\s+REFERENCES public\.profiles\(id\) ON DELETE SET NULL/)
    expect(resto).toMatch(/REVOKE SELECT \(perfil_sugerido_id\) ON public\.ronda_libre_jugadores FROM PUBLIC, anon, authenticated;/)
    expect(resto).not.toMatch(/\b(GRANT|POLICY|FUNCTION|TRIGGER|VIEW|UPDATE|DELETE FROM|INSERT INTO)\b/i)
  })

  it('eliminar_cuenta es la del baseline EXACTA más la anonimización de las tarjetas en que lo eligieron', () => {
    const nueva = eliminarCuenta(readMigration(MIGRACION))
    expect(nueva).toMatch(ANONIMIZACION)
    expect(nueva.replace(ANONIMIZACION, '\n')).toBe(eliminarCuenta(readMigration(BASELINE)))
    // La anonimización va antes de borrar el perfil (después, el ON DELETE SET NULL ya apagó la referencia).
    expect(nueva.search(ANONIMIZACION)).toBeLessThan(nueva.indexOf('DELETE FROM auth.users'))
  })

  it('la ÚLTIMA definición de eliminar_cuenta en las migraciones conserva la anonimización', () => {
    // Una migración futura que redefina la función sin copiar esta versión la perdería en silencio.
    expect(ultimaEliminarCuenta(realMigrations())?.file).toBe(MIGRACION_ORDEN_PLAYERS)
    expect(conservaAnonimizacion(realMigrations())).toBe(true)
    // Guard del detector: una redefinición posterior sin la anonimización se caza; con ella, no.
    const base = readMigration(BASELINE)
    const sin = { file: '20991231000000_redefine.sql', sql: functionDefinition(base, 'eliminar_cuenta')! }
    expect(conservaAnonimizacion([sin, ...realMigrations()])).toBe(false)
    const con = { file: '20991231000000_redefine.sql', sql: eliminarCuenta(readMigration(MIGRACION)) }
    expect(conservaAnonimizacion([...realMigrations(), con])).toBe(true)
  })

  it('TODA redefinición de eliminar_cuenta fuera del baseline trae la anonimización (--include-all no respeta el orden)', () => {
    expect(redefinicionesSinAnonimizar(realMigrations())).toEqual([])
    // Guard: una migración de timestamp ANTERIOR que la redefine sin el UPDATE se caza aunque no sea la última.
    const vieja = { file: '20261025000000_redefine.sql', sql: functionDefinition(readMigration(BASELINE), 'eliminar_cuenta')! }
    expect(conservaAnonimizacion([...realMigrations(), vieja])).toBe(true)
    expect(redefinicionesSinAnonimizar([...realMigrations(), vieja])).toEqual([vieja.file])
    // Y también dos definiciones en el mismo archivo, la primera sin el UPDATE.
    const doble = { file: '20991231000000_doble.sql', sql: `${vieja.sql};\n${eliminarCuenta(readMigration(MIGRACION))}` }
    expect(redefinicionesSinAnonimizar([doble])).toEqual([doble.file])
  })

  it('antes de esta migración, la definición vigente de eliminar_cuenta es la del baseline', () => {
    expect(ultimaEliminarCuenta(realMigrations().filter(m => m.file < MIGRACION))?.file).toBe(BASELINE)
  })

  it('el rollback devuelve eliminar_cuenta EXACTA del baseline antes de borrar la columna', () => {
    const rollback = readMigration('rollback/20261026_ronda_libre_jugadores_perfil_sugerido_rollback.sql')
    expect(eliminarCuenta(rollback)).toBe(eliminarCuenta(readMigration(BASELINE)))
    expect(rollback.indexOf('eliminar_cuenta(')).toBeLessThan(rollback.indexOf('DROP COLUMN'))
  })

  it('el rollback de 20261120 devuelve eliminar_cuenta EXACTA de 20261118', () => {
    const rollback = readMigration('rollback/20261120_eliminar_cuenta_orden_y_estado_obligatorio_rollback.sql')
    expect(eliminarCuenta(rollback)).toBe(eliminarCuenta(readMigration(MIGRACION_ORDEN_LOCKS)))
    expect(rollback).toMatch(/REVOKE ALL ON FUNCTION public\.eliminar_cuenta\(uuid\) FROM PUBLIC, anon, authenticated;/)
    expect(rollback).toMatch(/ALTER COLUMN estado DROP NOT NULL;/)
  })

  it('los lectores de permisos e índice siguen mirando user_id', () => {
    // Si alguno de estos se redefine en una migración posterior, la primera prueba ya lo vigila;
    // esto fija además que hoy dependen de user_id (el poder que el rival NO recibe).
    const baseline = readMigration(BASELINE)
    for (const fn of ['puede_anotar_ronda', 'calcular_indice_golfers']) {
      const def = functionDefinition(baseline, fn)
      expect(def, fn).toBeDefined()
      expect(def).toMatch(/user_id/)
      expect(def).not.toContain(COLUMNA)
    }
  })
})

const TABLA = String.raw`(?:"?public"?\.)?"?ronda_libre_jugadores"?(?!\w)`
const NO_ALIAS = new Set([
  'where', 'on', 'set', 'join', 'left', 'right', 'inner', 'full', 'cross', 'using', 'values', 'select', 'group', 'order',
  'limit', 'for', 'returning', 'as', 'and', 'or', 'union', 'except', 'intersect', 'window', 'having', 'offset', 'into',
  'add', 'alter', 'drop', 'enable', 'disable', 'owner', 'to', 'from', 'with', 'is', 'in', 'language', 'returns', 'then',
])

/**
 * Lugares donde un statement que toca ronda_libre_jugadores expone la fila entera (y con ella
 * perfil_sugerido_id) sin nombrar la columna. Se mira statement por statement, también dentro de los
 * cuerpos de función.
 */
function exposicionesSinNombrarla(sql: string): string[] {
  const hallazgos: string[] = []
  for (const stmt of sqlStatements(stripSqlComments(sql), { insideBodies: true })) {
    if (!new RegExp(TABLA, 'i').test(stmt)) continue
    const alias = [...stmt.matchAll(new RegExp(String.raw`${TABLA}\s+(?:as\s+)?"?([a-z_]\w*)"?`, 'gi'))]
      .map(m => m[1].toLowerCase())
      .filter(a => !NO_ALIAS.has(a))
    const nombres = ['ronda_libre_jugadores', ...alias].map(a => String.raw`"?${a}"?`).join('|')
    const reglas: [string, RegExp][] = [
      ['devuelve la fila entera', new RegExp(String.raw`\breturns\s+(?:setof\s+)?${TABLA}`, 'i')],
      ['variable %rowtype', new RegExp(String.raw`${TABLA}%rowtype`, 'i')],
      ['vista sobre la tabla', /\bcreate\s+(?:or\s+replace\s+)?(?:materialized\s+)?view\b/i],
      // El trigger recibe NEW/OLD: la fila entera, perfil_sugerido_id incluido. Única excepción: el que solo
      // ejecuta public.update_updated_at() (cierre automático) o public.skins_congelado_jugador() (Skins congelado) o
      // public.ronda_libre_jugadores_scores_por_la_tabla() (golpes por la tabla, 14-dic) o
      // public.ronda_libre_jugadores_hcp_a_mano_vigente() (el HCP a mano vale solo para su ronda, 30-dic);
      // sus cuerpos los fijan los tests de abajo.
      ['trigger sobre la tabla', /\bcreate\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\b(?![\s\S]*\bexecute\s+(?:function|procedure)\s+"?public"?\."?(?:update_updated_at|skins_congelado_jugador|ronda_libre_jugadores_scores_por_la_tabla|ronda_libre_jugadores_hcp_a_mano_vigente)"?\s*\(\s*\)\s*;?\s*$)/i],
      ['SELECT *', /\bselect\s+(?:distinct\s+)?\*/i],
      ['RETURNING *', /\breturning\s+\*/i],
      ['alias.*', new RegExp(String.raw`(?:^|[^\w"])(?:${nombres})\.\*`, 'i')],
      // La fila como argumento de CUALQUIER función y en cualquier posición: f(j), f(DISTINCT j),
      // f(j ORDER BY …), jsonb_build_object('jugador', j); FILTER (WHERE …) va después del paréntesis.
      ['fila como argumento', new RegExp(String.raw`\b\w+\s*\((?:[^;]*?[(,])?\s*(?:distinct\s+)?(?:${nombres})\s*(?:[,)]|order\s+by\b)`, 'i')],
      ['SELECT de la fila por alias', new RegExp(String.raw`\bselect\s+(?:distinct\s+)?(?:${nombres})(?:\s+(?:as\s+)?"?\w+"?)?\s*(?:,|\s(?:from|into)\b)`, 'i')],
    ]
    for (const [regla, re] of reglas) if (re.test(stmt)) hallazgos.push(`${regla}: ${stmt.slice(0, 120).replace(/\s+/g, ' ')}`)
  }
  return hallazgos
}

describe('perfil_sugerido_id no se expone sin nombrarla', () => {
  it('ninguna migración expone la fila entera de ronda_libre_jugadores', () => {
    const hallazgos = migrationFiles().flatMap(f => exposicionesSinNombrarla(readMigration(f)).map(h => `${f}: ${h}`))
    expect(hallazgos).toEqual([])
  })

  it('el único trigger permitido (update_updated_at) solo escribe NEW.updated_at, en todas sus definiciones', () => {
    const definiciones = [BASELINE, ...migrationFiles()].flatMap(f => {
      const def = functionDefinition(stripSqlComments(readMigration(f)), 'public.update_updated_at')
      return def ? [{ f, def }] : []
    })
    expect(definiciones.length).toBeGreaterThan(0)
    for (const { f, def } of definiciones) {
      const cuerpo = /\$(\w*)\$([\s\S]*?)\$\1\$/.exec(def)?.[2] ?? ''
      expect(cuerpo.replace(/\s+/g, ' ').trim(), f).toMatch(/^BEGIN NEW\.updated_at = NOW\(\); RETURN NEW; END;?$/i)
    }
  })

  it('el trigger del Skins congelado solo lee id, handicap, tees, ronda_id, scores y la X de NEW/OLD, en todas sus definiciones', () => {
    const definiciones = migrationFiles().flatMap(f => {
      const def = functionDefinition(stripSqlComments(readMigration(f)), 'public.skins_congelado_jugador')
      return def ? [{ f, def }] : []
    })
    expect(definiciones.length).toBeGreaterThan(0)
    for (const { f, def } of definiciones) {
      const cuerpo = /\$(\w*)\$([\s\S]*?)\$\1\$/.exec(def)?.[2] ?? ''
      expect(cuerpo, f).not.toContain(COLUMNA)
      const usos = [...cuerpo.matchAll(/\b(NEW|OLD)\b(\.\w+)?/gi)].map(m => `${m[1].toUpperCase()}${m[2] ?? ''}`)
      expect(new Set(usos), f).toEqual(new Set([
        'NEW.id', 'OLD.id', 'NEW.handicap', 'OLD.handicap', 'NEW.tees', 'OLD.tees', 'NEW.ronda_id', 'OLD.ronda_id',
        'NEW.scores', 'NEW.fuera_del_hoyo',
        'NEW', 'OLD',
      ]))
      // NEW y OLD sin columna solo como valor de retorno: nunca pasados a una función ni serializados.
      for (const fila of ['NEW', 'OLD']) {
        const sueltas = cuerpo.match(new RegExp(String.raw`\b${fila}\b(?!\.)`, 'gi'))?.length
        expect(sueltas, f).toBe((cuerpo.match(new RegExp(String.raw`\bRETURN ${fila}\b`, 'gi')) ?? []).length)
      }
    }
  })

  it('el trigger de golpes por la tabla solo lee scores y ronda_id de NEW/OLD, en todas sus definiciones', () => {
    const definiciones = migrationFiles().flatMap(f => {
      const def = functionDefinition(stripSqlComments(readMigration(f)), 'public.ronda_libre_jugadores_scores_por_la_tabla')
      return def ? [{ f, def }] : []
    })
    expect(definiciones.length).toBeGreaterThan(0)
    for (const { f, def } of definiciones) {
      const cuerpo = /\$(\w*)\$([\s\S]*?)\$\1\$/.exec(def)?.[2] ?? ''
      expect(cuerpo, f).not.toContain(COLUMNA)
      const usos = [...cuerpo.matchAll(/\b(NEW|OLD)\b(\.\w+)?/gi)].map(m => `${m[1].toUpperCase()}${m[2] ?? ''}`)
      expect(new Set(usos), f).toEqual(new Set(['NEW.scores', 'OLD.scores', 'NEW.ronda_id', 'OLD.ronda_id', 'NEW']))
      // NEW sin columna solo como valor de retorno: nunca pasado a una función ni serializado.
      const sueltas = cuerpo.match(/\bNEW\b(?!\.)/gi)?.length
      expect(sueltas, f).toBe((cuerpo.match(/\bRETURN NEW\b/gi) ?? []).length)
    }
  })

  it('el trigger del HCP a mano solo lee handicap y las dos marcas de NEW/OLD, en todas sus definiciones', () => {
    const definiciones = migrationFiles().flatMap(f => {
      const def = functionDefinition(stripSqlComments(readMigration(f)), 'public.ronda_libre_jugadores_hcp_a_mano_vigente')
      return def ? [{ f, def }] : []
    })
    expect(definiciones.length).toBeGreaterThan(0)
    for (const { f, def } of definiciones) {
      const cuerpo = /\$(\w*)\$([\s\S]*?)\$\1\$/.exec(def)?.[2] ?? ''
      expect(cuerpo, f).not.toContain(COLUMNA)
      const usos = [...cuerpo.matchAll(/\b(NEW|OLD)\b(\.\w+)?/gi)].map(m => `${m[1].toUpperCase()}${m[2] ?? ''}`)
      expect(new Set(usos), f).toEqual(new Set(['NEW.handicap', 'OLD.handicap', 'NEW.hcp_a_mano', 'OLD.hcp_a_mano', 'NEW.indice_propio', 'NEW']))
      // NEW sin columna solo como valor de retorno: nunca pasado a una función ni serializado.
      const sueltas = cuerpo.match(/\bNEW\b(?!\.)/gi)?.length
      expect(sueltas, f).toBe((cuerpo.match(/\bRETURN NEW\b/gi) ?? []).length)
    }
  })

  it('detecta cada forma de exponer la fila (guard del detector)', () => {
    const casos = [
      'CREATE FUNCTION f() RETURNS SETOF public.ronda_libre_jugadores LANGUAGE sql AS $$ SELECT j.id FROM ronda_libre_jugadores j $$;',
      'CREATE FUNCTION f() RETURNS ronda_libre_jugadores LANGUAGE sql AS $$ SELECT 1 $$;',
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE plpgsql AS $$ DECLARE r ronda_libre_jugadores%ROWTYPE; BEGIN RETURN 1; END $$;',
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE sql AS $$ SELECT row_to_json(j) FROM public.ronda_libre_jugadores j $$;',
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_agg(jug) FROM ronda_libre_jugadores AS jug $$;',
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE sql AS $$ SELECT to_jsonb(ronda_libre_jugadores) FROM ronda_libre_jugadores $$;',
      'CREATE FUNCTION f() RETURNS TABLE (x int) LANGUAGE sql AS $$ SELECT j.* FROM ronda_libre_jugadores j $$;',
      'CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $$ SELECT * FROM public.ronda_libre_jugadores WHERE id = 1 $$;',
      'CREATE VIEW v AS SELECT j.id, j.nombre FROM public.ronda_libre_jugadores j;',
      'CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $$ INSERT INTO ronda_libre_jugadores (nombre) VALUES (1) RETURNING * $$;',
      'SELECT array_agg(j) FROM ronda_libre_jugadores j;',
      'SELECT json_agg(DISTINCT j) FROM ronda_libre_jugadores j;',
      'SELECT jsonb_agg(j ORDER BY j.id) FROM ronda_libre_jugadores j;',
      'SELECT json_agg(j) FILTER (WHERE j.user_id IS NULL) FROM ronda_libre_jugadores j;',
      'SELECT array_to_json(array_agg(j)) FROM ronda_libre_jugadores j;',
      'SELECT array_to_json(j) FROM ronda_libre_jugadores j;',
      'SELECT j FROM ronda_libre_jugadores j;',
      'SELECT DISTINCT j, j.id FROM public.ronda_libre_jugadores AS j;',
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE plpgsql AS $$ DECLARE r record; BEGIN SELECT jug INTO r FROM ronda_libre_jugadores jug; RETURN 1; END $$;',
      'SELECT j AS fila FROM ronda_libre_jugadores j;',
      'SELECT j fila, j.id FROM ronda_libre_jugadores j;',
      "SELECT jsonb_build_object('jugador', j) FROM ronda_libre_jugadores j;",
      "SELECT jsonb_build_object('id', j.id, 'jugador', j, 'n', 1) FROM ronda_libre_jugadores j;",
      "SELECT coalesce(nullif(j.nombre, ''), 'x'), my_fn(1, j) FROM public.ronda_libre_jugadores j;",
      'CREATE TRIGGER t AFTER UPDATE ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION f();',
      'CREATE OR REPLACE TRIGGER t BEFORE INSERT ON ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION f();',
      // La excepción es exacta: otra función con el mismo prefijo no pasa.
      'CREATE TRIGGER t BEFORE UPDATE ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_y_mas();',
    ]
    for (const caso of casos) expect(exposicionesSinNombrarla(caso), caso).not.toEqual([])
  })

  it('no confunde lecturas por columna ni otras tablas con exposiciones (guard del detector)', () => {
    const limpios = [
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object(\'id\', j.id) FROM ronda_libre_jugadores j WHERE j.user_id = auth.uid() $$;',
      'CREATE FUNCTION f() RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN PERFORM 1 FROM ronda_libre_jugadores j; FOR k, v IN SELECT * FROM jsonb_each(p) LOOP END LOOP; END $$;',
      'CREATE FUNCTION f() RETURNS SETOF public.ronda_libre_jugadores_x LANGUAGE sql AS $$ SELECT 1 $$;',
      'UPDATE ronda_libre_jugadores SET pending_user_id = NULL WHERE pending_user_id = p_user_id;',
      'CREATE TRIGGER update_ronda_libre_jugadores_updated_at BEFORE UPDATE ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION public.update_updated_at()',
      'SELECT count(*) FROM ronda_libre_jugadores;',
      'SELECT jsonb_agg(j.id ORDER BY j.id) FROM ronda_libre_jugadores j;',
      'SELECT array_agg(DISTINCT j.ronda_id) FROM ronda_libre_jugadores j;',
      "SELECT json_agg(jsonb_build_object('n', j.nombre)) FILTER (WHERE j.user_id IS NULL) FROM ronda_libre_jugadores j;",
      'SELECT j.id, j.nombre FROM ronda_libre_jugadores j;',
      'SELECT jugadas FROM ronda_libre_jugadores j;',
      'SELECT array_to_json(array_agg(j.id)) FROM ronda_libre_jugadores j;',
      "SELECT jsonb_build_object('jugador', j.nombre) FROM ronda_libre_jugadores j;",
      "SELECT jsonb_build_object('j', 1, 'k', j.id) FROM ronda_libre_jugadores j;",
      'SELECT j.id AS fila FROM ronda_libre_jugadores j;',
      'SELECT j.id fila, j.nombre FROM ronda_libre_jugadores j;',
      'CREATE TRIGGER t AFTER UPDATE ON public.rondas_libres FOR EACH ROW EXECUTE FUNCTION f();',
      'INSERT INTO ronda_libre_jugadores (ronda_id, nombre) VALUES (1, 2);',
    ]
    for (const caso of limpios) expect(exposicionesSinNombrarla(caso), caso).toEqual([])
  })
})
