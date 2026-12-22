/**
 * Candado del trabajo pesado: un solo verify / build / suite completa de tests a la vez en todo el PC.
 *
 * Por qué: el PC tiene 16 GB (15,3 visibles). Un verify usa 3-4 GB; dos sesiones de Claude haciéndolo a la vez dejan a
 * Windows sin memoria y el sistema mata procesos a la mitad (22-dic-2026: tres cortes en un día). Antes el candado
 * era voluntario (.claude/noche/pesado.sh) y una sesión que no lo usaba tumbaba a la otra; ahora lo toman solos
 * `npm run verify`, el hook pre-push, `npm run build` y `npm test`.
 *
 * El candado es un directorio dentro del git común (`git rev-parse --git-common-dir`): lo comparten todos los worktrees.
 * Es reentrante por variable de entorno: quien lo tiene exporta CANDADO_PESADO=<token> y sus hijos (el build dentro del
 * verify) no lo vuelven a pedir. Se libera solo si el dueño murió (pid que ya no existe) o pasó el tope de horas.
 * En CI y en Vercel no aplica (cada máquina es una sola tarea).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const VARIABLE = 'CANDADO_PESADO'
// Tope por si Windows reutilizó el pid del dueño (un pid reciclado retendría el candado para siempre). Holgado: un
// falso «abandonado» hace correr dos trabajos pesados juntos, que es justo lo que se quiere evitar.
const TOPE_MS = 120 * 60 * 1000
const ESPERA_MS = 15 * 1000
// Un candado sin quien.json legible: recién creado (el dueño aún no lo escribe) o huérfano (murió entre el mkdir y la
// escritura, o Windows no dejó borrar el directorio). Pasada esta gracia se trata como abandonado.
const GRACIA_SIN_DUENO_MS = 60 * 1000

export function directorioDelCandado(cwd = process.cwd()) {
  const comun = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, encoding: 'utf8' }).trim()
  return path.join(comun, 'candado-pesado')
}

/** Sin candado en CI/Vercel, o cuando el proceso padre ya lo tiene (reentrante). */
export function noHaceFalta(env = process.env) {
  return Boolean(env.CI || env.VERCEL || env[VARIABLE])
}

function vive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

/** ¿El candado que encontramos quedó abandonado? Dueño muerto, sin datos legibles, o más viejo que el tope. */
export function estaAbandonado(quien, ahora = Date.now(), viveFn = vive) {
  if (!quien || !Number.isInteger(quien.pid) || !Number.isFinite(quien.desde)) return true
  if (ahora - quien.desde > TOPE_MS) return true
  return !viveFn(quien.pid)
}

function leerQuien(dir) {
  try {
    return JSON.parse(readFileSync(path.join(dir, 'quien.json'), 'utf8'))
  } catch {
    return null
  }
}

/** Borrado que no revienta en Windows (Defender o el indexador pueden tener el archivo abierto un instante). */
function borrar(dir) {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  } catch {}
}

function edadMs(dir, ahora = Date.now()) {
  try {
    return ahora - statSync(dir).mtimeMs
  } catch {
    return 0
  }
}

/** File ID del directorio (NTFS lo conserva al renombrar y no lo repite al recrear); null si no se pudo leer. */
function identidad(dir) {
  try {
    return statSync(dir, { bigint: true }).ino
  } catch {
    return null
  }
}

/**
 * Saca un candado abandonado sin pisar a otro que lo libere al mismo tiempo: primero se renombra (atómico; si falla,
 * otro ganó) y se confirma que lo renombrado es el mismo que se juzgó abandonado; si no, se devuelve.
 */
export function sacarAbandonado(dir, tokenJuzgado, inoJuzgado) {
  const aparte = `${dir}.muerto-${process.pid}-${Date.now()}`
  try {
    renameSync(dir, aparte)
  } catch {
    return
  }
  // Mismo directorio (el file ID de NTFS sobrevive al rename) y mismo dueño: si no, alguien lo recreó entretanto.
  if (inoJuzgado === null || identidad(aparte) !== inoJuzgado || leerQuien(aparte)?.token !== tokenJuzgado) {
    try {
      renameSync(aparte, dir)
    } catch {
      // Otro tomó `dir` entre ambos renames: hay dos candados vivos y uno de ellos queda sin directorio (carrera de
      // milisegundos, inherente a un candado de directorios). Se borra el apartado para no dejar basura.
      borrar(aparte)
    }
    return
  }
  borrar(aparte)
}

const dormir = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/**
 * Toma el candado (espera lo que haga falta) y devuelve la función que lo suelta. Lo suelta también al salir el proceso.
 * Exporta CANDADO_PESADO en process.env para que los hijos no lo vuelvan a pedir.
 */
export function tomarCandado(etiqueta, { dir, log = console.error, env = process.env } = {}) {
  if (noHaceFalta(env)) return () => {}
  if (!dir) {
    try {
      dir = directorioDelCandado()
    } catch {
      return () => {} // fuera de un repo git (no debería pasar en el PC): sin candado antes que sin build
    }
  }
  const token = `${process.pid}-${Date.now()}`
  let avisos = 0
  for (;;) {
    try {
      mkdirSync(dir)
      break
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      const ino = identidad(dir)
      const quien = leerQuien(dir)
      if (ino === null) {
        dormir(50) // lo soltaron recién: reintentar el mkdir (sin girar en vacío si el stat sigue fallando)
        continue
      }
      if (quien ? estaAbandonado(quien) : edadMs(dir) > GRACIA_SIN_DUENO_MS) {
        log(`[candado] liberando el de «${quien?.etiqueta ?? 'sin dueño'}» (pid ${quien?.pid ?? '?'}): ya no está corriendo`)
        sacarAbandonado(dir, quien?.token, ino)
        continue
      }
      if (avisos++ % 20 === 0) {
        log(`[candado] esperando: el trabajo pesado «${quien?.etiqueta ?? '?'}» está corriendo; uno a la vez para no quedar sin memoria`)
      }
      dormir(ESPERA_MS)
    }
  }
  writeFileSync(path.join(dir, 'quien.json'), JSON.stringify({ etiqueta, pid: process.pid, desde: Date.now(), token }))
  env[VARIABLE] = token
  let suelto = false
  const soltar = () => {
    if (suelto) return
    suelto = true
    if (leerQuien(dir)?.token === token) borrar(dir)
  }
  process.on('exit', soltar)
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => { soltar(); process.exit(130) })
  return soltar
}
