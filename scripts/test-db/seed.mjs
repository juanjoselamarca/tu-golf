#!/usr/bin/env node
/**
 * Llena la base de pruebas (`golfersplus-test`) con lo mínimo que piden los tests: el catálogo de canchas
 * y las filas fijas que leen los tests (torneos gate-scorer-*, ronda demo GATEB2BN…). Los datos están versionados
 * en scripts/test-db/seed-data/<tabla>.json (exportados de prod el 19-oct-2026); el seed no habla con prod.
 * Qué tablas y por qué: scripts/test-db/seed-manifest.json. Correr DESPUÉS de sync-schema.mjs.
 *
 * Reglas:
 *   - Ningún dato personal de usuarios reales: las cuentas de la base de pruebas se crean acá con
 *     auth.admin.createUser, y en seed-data toda columna que apunta a una persona (manifiesto → `usuarios`) trae
 *     null o el nombre del rol ("dueno"), que el seed cambia por el id de su cuenta. Si no, aborta antes de escribir.
 *   - Las cuentas de la base de pruebas son todas @golfersplus-test.local y se CONSERVAN entre corridas (sus ids
 *     son estables: fixtures por organizer_id, scripts que filtran al usuario E2E). Se crean sólo las que falten y,
 *     como sync-schema vacía `profiles`, se repone la fila de perfil de cada cuenta. Si aparece una cuenta con
 *     otro dominio, el seed aborta.
 *   - Además de los ids de usuarios reales, aborta si una fila trae un email que no sea @golfersplus-test.local.
 *   - Idempotente: upsert por llave primaria.
 *
 * Uso:  node --env-file=.env.local scripts/test-db/seed.mjs
 *       Con TEST_SUPABASE_URL local (http://127.0.0.1:…) siembra el `supabase start` local por su Postgres
 *       (TEST_SUPABASE_DB_URL): lo hace `npm run db:local`.
 * Env:  TEST_SUPABASE_URL · TEST_SUPABASE_SERVICE_ROLE_KEY · SUPABASE_ACCESS_TOKEN ·
 *       TEST_E2E_USER_PASSWORD (contraseña del usuario E2E de la base de pruebas) · TEST_SUPABASE_DB_URL (solo local)
 */
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { sqlEn, lit, qi } from '../lib/management-sql.mjs'
import { localSql } from '../lib/local-sql.mjs'
import { resolverDestino } from './proyectos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = join(AQUI, '..', '..')
const DOMINIO_PRUEBAS = '@golfersplus-test.local'
export const TEST_E2E_EMAIL = `e2e-test${DOMINIO_PRUEBAS}`
const LOTE_BYTES = 600_000 // la Management API rechaza cuerpos grandes (413): mismo margen que respaldo/restaurar.mjs

export const manifiesto = JSON.parse(readFileSync(join(AQUI, 'seed-manifest.json'), 'utf8'))
export const DIR_SEED_DATA = join(AQUI, 'seed-data')

/** Filas de seed-data/ en el orden del manifiesto (cada tabla después de las que referencia). Lanza si una fila trae datos personales o columnas distintas a las demás. */
export function leerSeedData() {
  return [...manifiesto.catalogo.map(tabla => ({ tabla })), ...manifiesto.fixtures].map(({ tabla, usuarios = {} }) => {
    const filas = JSON.parse(readFileSync(join(DIR_SEED_DATA, `${tabla}.json`), 'utf8'))
    verificarMismasColumnas(tabla, filas)
    for (const f of filas) verificarSinDatosPersonales(tabla, f, usuarios)
    return { tabla, usuarios, filas }
  })
}

/** Una fila sin una columna que las demás traen quedaría en null y no en su DEFAULT (se siembran juntas). */
export function verificarMismasColumnas(tabla, filas) {
  const firma = f => Object.keys(f).sort().join(',')
  const i = filas.findIndex(f => firma(f) !== firma(filas[0]))
  if (i >= 0) throw new Error(`${tabla}: la fila ${i} de seed-data no trae las mismas columnas que la primera`)
}

/** Columnas escribibles (no generadas), llave primaria, identity y FK a sí misma de una tabla en la base de pruebas. */
async function estructura(sql, tabla) {
  const columnas = await sql(`select column_name c, is_generated g, identity_generation i from information_schema.columns
    where table_schema='public' and table_name=${lit(tabla)} order by ordinal_position`)
  if (!columnas.length) throw new Error(`public.${tabla} no existe en la base de pruebas (¿falta correr sync-schema.mjs?)`)
  const pk = (await sql(`select a.attname c from pg_index x join pg_attribute a on a.attrelid=x.indrelid and a.attnum=any(x.indkey)
    where x.indrelid=${lit(`public.${tabla}`)}::regclass and x.indisprimary`)).map(r => r.c)
  if (!pk.length) throw new Error(`public.${tabla} no tiene llave primaria: no se puede sembrar idempotente`)
  const selfFk = (await sql(`select count(*)::int n from pg_constraint where contype='f' and conrelid=confrelid
    and conrelid=${lit(`public.${tabla}`)}::regclass`))[0].n > 0
  return { columnas, pk, selfFk }
}

/** Solo las columnas que trae seed-data: una columna que prod agregó después del export toma su DEFAULT, no null. */
export function columnasASembrar(tabla, columnas, filas) {
  const presentes = new Set(filas.flatMap(Object.keys))
  const sobran = [...presentes].filter(c => !columnas.some(x => x.c === c))
  if (sobran.length) throw new Error(`${tabla}: seed-data trae columnas que la tabla ya no tiene (${sobran.join(', ')}): actualizar seed-data`)
  return columnas.filter(c => c.g !== 'ALWAYS' && presentes.has(c.c)).map(c => c.c)
}

async function upsert(sql, tabla, filas) {
  if (!filas.length) return 0
  const { columnas, pk, selfFk } = await estructura(sql, tabla)
  const cols = columnasASembrar(tabla, columnas, filas)
  const identity = columnas.some(c => c.i === 'ALWAYS')
  const lotes = []
  for (let i = 0, actual = [], tam = 0; i <= filas.length; i++) {
    const f = filas[i]
    const t = f ? Buffer.byteLength(JSON.stringify(f)) : 0
    if (actual.length && (!f || tam + t > LOTE_BYTES)) { lotes.push(actual); actual = []; tam = 0 }
    if (f) { actual.push(f); tam += t }
  }
  // Una FK a la misma tabla (courses.parent_id) se valida al final de CADA sentencia: en un solo lote da igual el
  // orden; repartida en varios, un hijo podría llegar antes que su padre. Hoy courses cabe holgado en un lote.
  if (selfFk && lotes.length > 1) throw new Error(`${tabla}: tiene FK a sí misma y no cabe en un lote (${lotes.length}); ordenar por FK como restaurar.mjs`)
  const lista = cols.map(qi).join(', ')
  const actualizar = cols.filter(c => !pk.includes(c)).map(c => `${qi(c)} = excluded.${qi(c)}`).join(', ')
  for (const lote of lotes) {
    await sql(`insert into public.${qi(tabla)} (${lista})${identity ? ' overriding system value' : ''}
      select ${cols.map(c => `r.${qi(c)}`).join(', ')} from json_populate_recordset(null::public.${qi(tabla)}, ${lit(JSON.stringify(lote))}::json) r
      on conflict (${pk.map(qi).join(', ')}) do ${actualizar ? `update set ${actualizar}` : 'nothing'}`)
  }
  // Secuencias (serial/identity) al máximo sembrado: los inserts de los tests no chocan con ids copiados.
  await sql(`select setval(s.seq, greatest((select coalesce(max(v), 0) from (select (to_jsonb(t)->>s.col)::bigint v from public.${qi(tabla)} t) m), 1))
    from (select a.attname col, pg_get_serial_sequence(${lit(`public.${tabla}`)}, a.attname) seq from pg_attribute a
      where a.attrelid=${lit(`public.${tabla}`)}::regclass and a.attnum>0 and not a.attisdropped) s where s.seq is not null`)
  return filas.length
}

/** Cuentas de la base de pruebas: todas sintéticas. Aborta si hay alguna fuera del dominio de pruebas. → Map email→id */
async function cuentasExistentes(sql) {
  const filas = await sql('select id::text id, email from auth.users')
  const ajenas = filas.filter(u => !esEmailDePruebas(u.email))
  if (ajenas.length) throw new Error(`la base de pruebas tiene ${ajenas.length} cuenta(s) fuera de ${DOMINIO_PRUEBAS}: revisar a mano`)
  return new Map(filas.map(u => [u.email, u.id]))
}

async function asegurarCuenta(admin, existentes, email, nombre, password) {
  if (existentes.has(email)) {
    if (password) {
      // La contraseña del usuario E2E es la del secret: si el secret cambió, la cuenta se alinea.
      const { error } = await admin.auth.admin.updateUserById(existentes.get(email), { password })
      if (error) throw new Error(`no se pudo fijar la contraseña de ${email}: ${error.message}`)
    }
    return existentes.get(email)
  }
  const { data, error } = await admin.auth.admin.createUser({
    email, password: password ?? `Seed-${crypto.randomUUID()}`, email_confirm: true, user_metadata: { name: nombre, seed: true },
  })
  if (error || !data.user) throw new Error(`no se pudo crear ${email}: ${error?.message}`)
  existentes.set(email, data.user.id)
  return data.user.id
}

/**
 * sync-schema vacía `profiles`, pero las cuentas de auth sobreviven: se repone la fila que habría creado el trigger
 * on_auth_user_created (public.handle_new_user). Si handle_new_user cambia en prod, agregar su versión acá (el sync
 * deja la función a la vista).
 */
/**
 * Normaliza un cuerpo plpgsql para comparar: minúsculas, sin calificar `public.` y espacios colapsados, pero SÓLO
 * fuera de los literales '…' ('player' ≠ 'Player'; las claves JSON distinguen mayúsculas).
 */
export function normalizarCuerpo(texto) {
  return String(texto ?? '')
    .split(/('(?:[^']|'')*')/)
    .map((p, i) => (i % 2 ? p : p.toLowerCase().replace(/\bpublic\./g, '').replace(/\s+/g, ' ')))
    .join('')
    .trim()
}

/**
 * Versiones conocidas del cuerpo (BEGIN … END;) de public.handle_new_user, cada una con las columnas y expresiones
 * que reponerPerfiles inserta para replicarla exactamente. Si prod trae otra (otra columna, un ON CONFLICT…), el
 * seed aborta en vez de sembrar perfiles distintos a los que crea la app.
 *
 * Conviven dos mientras la migración 20261222150000_indice_del_registro (#777) va de main a prod: la base de pruebas
 * copia prod cada noche y puede tener cualquiera de las dos. La vieja se conserva mientras el rollback de esa
 * migración sea viable: el rollback restaura exactamente ese cuerpo.
 */
export const VERSIONES_HANDLE_NEW_USER = [
  {
    nombre: 'con-indice (#777, 22-dic-2026)',
    cuerpo: `BEGIN
  INSERT INTO public.profiles (id, email, name, role, indice)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    'player',
    public.indice_de_metadata(NEW.raw_user_meta_data)
  );
  RETURN NEW;
END;`,
    columnas: 'id, email, name, role, indice',
    valores: "u.id, u.email, coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)), 'player', public.indice_de_metadata(u.raw_user_meta_data)",
  },
  {
    nombre: 'sin-indice (08-oct-2026)',
    cuerpo: `BEGIN
  INSERT INTO public.profiles (id, email, name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    'player'
  );
  RETURN NEW;
END;`,
    columnas: 'id, email, name, role',
    valores: "u.id, u.email, coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)), 'player'",
  },
]

function cuerpoDe(def) {
  const norm = normalizarCuerpo(def)
  const ini = norm.indexOf('begin ')
  const fin = norm.lastIndexOf('end;')
  return ini >= 0 && fin > ini ? norm.slice(ini, fin + 'end;'.length) : norm
}

/** Puro: la versión de VERSIONES_HANDLE_NEW_USER con que calza la definición, o null. */
export function versionDeHandleNewUser(def) {
  const actual = cuerpoDe(def)
  return VERSIONES_HANDLE_NEW_USER.find(v => normalizarCuerpo(v.cuerpo) === actual) ?? null
}

/** Puro: null si la definición calza con alguna versión conocida; si no, { esperado, actual } normalizados. */
export function derivaHandleNewUser(def) {
  if (versionDeHandleNewUser(def)) return null
  return { esperado: VERSIONES_HANDLE_NEW_USER.map(v => normalizarCuerpo(v.cuerpo)).join('\n  o:        '), actual: cuerpoDe(def) }
}

async function reponerPerfiles(sql) {
  // La función viene de prod (sync-schema). Si cambió, esto ya no replica el trigger: mejor romper el seed que
  // sembrar perfiles distintos a los que crea la app.
  const [{ def }] = await sql("select pg_get_functiondef('public.handle_new_user'::regproc) def")
  const version = versionDeHandleNewUser(def)
  if (!version) {
    const deriva = derivaHandleNewUser(def)
    throw new Error(`public.handle_new_user cambió y reponerPerfiles ya no la replica. Agregar la versión a VERSIONES_HANDLE_NEW_USER en seed.mjs.
  esperado: ${deriva.esperado}
  actual:   ${deriva.actual}`)
  }
  const [{ n }] = await sql(`with i as (insert into public.profiles (${version.columnas})
    select ${version.valores} from auth.users u
    on conflict (id) do nothing returning 1) select count(*)::int n from i`)
  return n
}

// Los puntos van ESCAPADOS: sin eso 'juan@gmail.com e2e@golfersplus-test.local' era UN match que terminaba en el
// dominio de pruebas y pasaba la guarda (revisión Fable #515, 2ª vuelta).
const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g

/** Predicado único: ¿este email es de una cuenta sintética de la base de pruebas? */
export const esEmailDePruebas = e => typeof e === 'string' && e.toLowerCase().endsWith(DOMINIO_PRUEBAS)

/**
 * Lanza si una columna de persona (`usuarios` del manifiesto) no trae null o el nombre de su rol, o si la fila
 * (todo su JSON) trae un email fuera del dominio de pruebas.
 */
export function verificarSinDatosPersonales(tabla, fila, usuarios) {
  for (const [col, destino] of Object.entries(usuarios)) {
    if (!(col in fila)) throw new Error(`${tabla}.${col} no está en seed-data: actualizar seed-manifest.json`)
    if (fila[col] != null && fila[col] !== destino) {
      throw new Error(`${tabla}.${col} trae un valor que no es ${destino === 'null' ? 'null' : `null ni "${destino}"`}: en seed-data las personas son roles del manifiesto`)
    }
  }
  for (const m of JSON.stringify(fila).matchAll(RE_EMAIL)) {
    if (!esEmailDePruebas(m[0])) throw new Error(`${tabla}: una fila trae un email fuera de ${DOMINIO_PRUEBAS} (…@${m[0].split('@')[1]}). Excluirla o reescribirla en seed-manifest.json`)
  }
}

async function main() {
  const url = process.env.TEST_SUPABASE_URL
  const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY
  const e2ePassword = process.env.TEST_E2E_USER_PASSWORD
  if (!key) throw new Error('falta TEST_SUPABASE_SERVICE_ROLE_KEY')
  if (!e2ePassword) throw new Error('falta TEST_E2E_USER_PASSWORD (contraseña del usuario E2E en la base de pruebas)')
  const destino = await resolverDestino()
  if (destino.local && !process.env.TEST_SUPABASE_DB_URL) throw new Error('falta TEST_SUPABASE_DB_URL (Postgres del Supabase local)')
  const sql = destino.local ? q => localSql(process.env.TEST_SUPABASE_DB_URL, q) : q => sqlEn(destino.ref, q)
  console.log(`destino (pruebas): ${destino.local ? url : destino.ref}`)

  // 1) Leer y verificar todo seed-data antes de escribir nada.
  const lecturas = leerSeedData()

  // 2) Cuentas sintéticas.
  const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const existentes = await cuentasExistentes(sql)
  const antes = existentes.size
  const cuentas = {}
  for (const [rol, u] of Object.entries(manifiesto.usuarios)) cuentas[rol] = await asegurarCuenta(admin, existentes, u.email, u.nombre)
  const e2eEmail = process.env.TEST_E2E_USER_EMAIL || TEST_E2E_EMAIL
  if (existentes.has(e2eEmail)) await asegurarCuenta(admin, existentes, e2eEmail, null, e2ePassword)
  console.log(`cuentas: ${antes} conservadas, ${existentes.size - antes} creadas; perfiles repuestos: ${await reponerPerfiles(sql)}`)

  // 3) Cada rol pasa a ser el id de su cuenta.
  for (const l of lecturas) {
    for (const f of l.filas) {
      for (const [col, destino] of Object.entries(l.usuarios)) {
        if (f[col] != null) f[col] = cuentas[destino] ?? (() => { throw new Error(`usuario "${destino}" no está en el manifiesto`) })()
      }
    }
  }

  // 4) Escribir en orden (catálogo → fixtures, cada tabla después de las que referencia).
  const resumen = []
  for (const l of lecturas) {
    resumen.push(`${l.tabla} ${await upsert(sql, l.tabla, l.filas)}`)
  }
  console.log(`sembrado: ${resumen.join(' · ')}`)

  // 5) Usuario E2E con el script de siempre, apuntado a la base de pruebas (crea también su torneo semilla).
  const r = spawnSync(process.execPath, [join(RAIZ, 'scripts', 'setup-e2e-user.mjs')], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, E2E_SETUP_PASSWORD: e2ePassword },
    encoding: 'utf8',
  })
  process.stdout.write(r.stdout ?? '')
  if (r.status !== 0) throw new Error(`setup-e2e-user.mjs falló (exit ${r.status}): ${(r.stderr ?? '').slice(0, 500)}`)

  await sql(`notify pgrst, 'reload schema'`)
  console.log('✔ seed de la base de pruebas completo')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(`✘ seed: ${e.message}`); process.exitCode = 1 })
}
