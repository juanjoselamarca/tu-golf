#!/usr/bin/env node
/**
 * Respaldo diario de la base de producción (incidente 02-oct-2026).
 *
 * Por qué existe: el proyecto está en el plan FREE de Supabase, que no tiene NINGÚN backup ni PITR.
 * Si se corrompe o se borra algo, sin esto no hay vuelta atrás.
 *
 * Cómo: exporta cada tabla (todas las de `public` y `respaldos` + las cuentas de `auth`, ver tablas-auth.mjs) como JSON vía exec_sql
 * en solo lectura (scripts/lib/exec-sql.mjs: service key, sin la clave directa de Postgres ni el token de la
 * Management API) y lo guarda comprimido en una carpeta de OneDrive FUERA del repo
 * (el repo es público: un respaldo ahí expondría datos de usuarios; el script se niega a escribir dentro de
 * un repo git). OneDrive lo sube a la nube: copia fuera de Supabase y fuera del PC.
 *   - Verificación: cada tabla se exporta con su count(*) en la misma consulta (misma snapshot).
 *   - Secretos que no hacen falta para reconstruir cuentas (tokens de confirmación/recuperación, secreto TOTP)
 *     no se exportan.
 *   - Retención: borra respaldos de más de RETENCION_DIAS, pero SOLO si el de hoy salió completo y solo
 *     carpetas que son respaldos (tienen _manifiesto.json).
 *   - Si algo falla: aviso por Telegram (no queda solo en un log que nadie lee).
 *   - Pausa entre tablas: la primera corrida sin pausa degradó la base free (~0,5 GB).
 * El esquema no se respalda acá: vive en `supabase/migrations/`. Restaurar: scripts/respaldo/restaurar.mjs
 * (manual en docs/claude/respaldos.md).
 *
 * Uso:  node --env-file=.env.local scripts/respaldo/respaldo-diario.mjs [--destino <carpeta>]
 */
import { mkdirSync, writeFileSync, renameSync, rmSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { homedir } from 'node:os'
import { gzipSync } from 'node:zlib'
import { projectRefDe } from '../lib/supabase-ref.mjs'
import { execSql as sql } from '../lib/exec-sql.mjs'
import { sendNew } from '../ceo/telegram.mjs'
import { AUTH_TABLAS, SCHEMAS_RESPALDADOS } from './tablas-auth.mjs'
import { avisosDeCobertura, avisosDeCopiasEncogidas, conservarElDeHoy } from './cobertura.mjs'
import { diasConRespaldo, leerManifiestos } from './manifiestos.mjs'

const RETENCION_DIAS = 30
const PAUSA_MS = 2_000
const argv = process.argv.slice(2)
const iDest = argv.indexOf('--destino')
if (iDest >= 0 && (!argv[iDest + 1] || argv[iDest + 1].startsWith('--'))) { console.error('--destino requiere una carpeta.'); process.exit(1) }
const RAIZ = resolve(iDest >= 0 ? argv[iDest + 1] : join(homedir(), 'OneDrive', 'GolfersPlus-Respaldos'))
const REF = projectRefDe(process.env.NEXT_PUBLIC_SUPABASE_URL)

function dentroDeUnRepo(dir) {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return d
    if (dirname(d) === d) return null
  }
}

const ident = t => t.split('.').map(p => `"${p.replace(/"/g, '""')}"`).join('.')
const lit = s => `'${String(s).replace(/'/g, "''")}'`

const DIA = new Date().toISOString().slice(0, 10)
const CARPETA = join(RAIZ, DIA)

async function respaldar() {
  if (!REF || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (.env.local)')
  const repo = dentroDeUnRepo(RAIZ)
  if (repo) throw new Error(`el destino ${RAIZ} está dentro del repo ${repo}: un respaldo ahí puede terminar commiteado`)
  const dia = DIA
  const carpeta = CARPETA
  // Los respaldos anteriores a hoy: la única referencia de qué se respaldaba. `previo` es el último que exportó algo.
  const guardados = leerManifiestos(RAIZ)
  const manifiestos = guardados.filter(m => m.dia < DIA)
  const deHoy = guardados.find(m => m.dia === DIA) ?? null
  const previo = manifiestos.findLast(m => Object.keys(m.tablas ?? {}).length) ?? null
  mkdirSync(carpeta, { recursive: true })

  // Los schemas salen de `SCHEMAS_RESPALDADOS` (tablas-auth.mjs), la misma lista contra la que
  // `restaurar.mjs` valida `--tabla`: así un schema nuevo queda respaldado Y restaurable de una,
  // sin que haya que acordarse del otro script. Las tablas se leen como `postgres` (`exec_sql` es
  // SECURITY DEFINER de postgres, dueño de `respaldos`), así que el RLS del respaldo no las tapa.
  const schemas = SCHEMAS_RESPALDADOS.map(lit).join(',')
  const publicas = (await sql(
    `select table_schema||'.'||table_name tabla from information_schema.tables where table_type='BASE TABLE' and table_schema in (${schemas}) order by 1`,
  )).map(x => x.tabla)

  const tablas = [...publicas.map(t => [t, []]), ...Object.entries(AUTH_TABLAS).map(([t, v]) => [t, v.sinColumnas])]
  const migraciones = (await sql('select version, name from supabase_migrations.schema_migrations order by version')).map(m => `${m.version} ${m.name}`)

  // ¿La cobertura de hoy es la de ayer? El criterio y sus dos casos viven en `cobertura.mjs`, que
  // tiene canario propio (este archivo corre al importarse, así que no se puede probar). Los avisos
  // entran al manifiesto como errores: eso lo deja `completo: false` —la retención no purga los
  // respaldos buenos y el final avisa por Telegram— y además se dumpea todo el resto.
  const existentes = (await sql(`select nspname from pg_namespace where nspname in (${schemas})`)).map(x => x.nspname)
  const avisos = avisosDeCobertura({ schemasExistentes: existentes, tablas: tablas.map(([t]) => t), previo })

  const manifiesto = { fecha: new Date().toISOString(), proyecto: REF, completo: false, migraciones, tablas: {}, errores: [...avisos] }
  let bytes = 0
  for (const [t, sinColumnas] of tablas) {
    try {
      const quitar = sinColumnas.map(c => ` - ${lit(c)}`).join('')
      // Filas y conteo en la MISMA consulta (misma snapshot): la verificación no depende de escrituras concurrentes.
      const [{ filas, n }] = await sql(`select coalesce(json_agg(to_jsonb(x)${quitar}), '[]'::json) filas, count(*)::int n from ${ident(t)} x`)
      if (!Array.isArray(filas) || filas.length !== n) throw new Error(`verificación: exportó ${filas?.length} de ${n} filas`)
      if (conservarElDeHoy(t, n, deHoy)) {
        manifiesto.tablas[t] = deHoy.tablas[t]
        manifiesto.errores.push(`${t} tiene ${n} filas y en la corrida anterior de hoy tenía ${deHoy.tablas[t].filas}: la copia perdió datos. Se conserva el archivo de esa corrida.`)
      } else {
        const gz = gzipSync(JSON.stringify(filas))
        // A un temporal y después el nombre: si la escritura se corta, el archivo de la corrida anterior queda entero.
        const archivo = join(carpeta, `${t}.json.gz`)
        writeFileSync(`${archivo}.tmp`, gz)
        renameSync(`${archivo}.tmp`, archivo)
        manifiesto.tablas[t] = { filas: n, bytes: gz.length }
        bytes += gz.length
      }
    } catch (e) {
      manifiesto.errores.push(`${t}: ${e.message}`)
      // El archivo de la corrida anterior de hoy sigue ahí: si sale del manifiesto, la próxima corrida lo sobrescribe.
      if (conservarElDeHoy(t, 0, deHoy)) manifiesto.tablas[t] = deHoy.tablas[t]
    }
    await new Promise(r => setTimeout(r, PAUSA_MS))
  }
  manifiesto.errores.push(...avisosDeCopiasEncogidas({ tablas: manifiesto.tablas, manifiestos }))
  manifiesto.completo = manifiesto.errores.length === 0
  writeFileSync(join(carpeta, '_manifiesto.json'), JSON.stringify(manifiesto, null, 2))

  // Retención: solo con un respaldo completo hoy, y solo carpetas que son respaldos (tienen _manifiesto.json).
  if (manifiesto.completo) {
    const limite = Date.now() - RETENCION_DIAS * 864e5
    for (const d of diasConRespaldo(RAIZ)) {
      if (d !== dia && Date.parse(`${d}T00:00:00Z`) < limite) rmSync(join(RAIZ, d), { recursive: true, force: true })
    }
  }

  const filas = Object.values(manifiesto.tablas).reduce((a, b) => a + b.filas, 0)
  console.log(`${new Date().toISOString()} Respaldo ${dia}: ${Object.keys(manifiesto.tablas).length}/${tablas.length} tablas · ${filas.toLocaleString('es-CL')} filas · ${(bytes / 1e6).toFixed(1)} MB → ${carpeta}`)
  if (!manifiesto.completo) throw new Error(`respaldo INCOMPLETO (${manifiesto.errores.length} avisos):\n- ${manifiesto.errores.join('\n- ')}`)
}

try {
  await respaldar()
} catch (e) {
  // Una carpeta del día sin `_manifiesto.json` es invisible para la retención (que solo borra
  // carpetas que son respaldos) y se quedaría ahí para siempre. Si el fallo fue antes de escribirlo,
  // se deja uno que diga que ese día no tiene respaldo.
  if (existsSync(CARPETA) && !existsSync(join(CARPETA, '_manifiesto.json'))) {
    try {
      writeFileSync(join(CARPETA, '_manifiesto.json'), JSON.stringify({ fecha: new Date().toISOString(), proyecto: REF, completo: false, migraciones: [], tablas: {}, errores: [e.message] }, null, 2))
    } catch { /* si tampoco se puede escribir, el aviso de Telegram es lo que queda */ }
  }
  console.error(`${new Date().toISOString()} ERROR respaldo: ${e.message}`)
  await sendNew(`⚠️ Golfers+: el respaldo diario de la base falló.\n${e.message.slice(0, 800)}\nManual: docs/claude/respaldos.md`, m => console.log(m))
  process.exitCode = 1
}
