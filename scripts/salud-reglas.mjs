#!/usr/bin/env node
/**
 * Salud de las reglas del proyecto: detecta las que quedaron viejas (docs/claude/reglas-vivas.md).
 *
 *   node scripts/salud-reglas.mjs           informe completo (sale con 1 si hay hallazgos)
 *   node scripts/salud-reglas.mjs --breve   una línea, solo si hay algo (hook SessionStart; siempre sale con 0)
 *
 * La parte del repo también corre como test: una regla que cita un archivo borrado no pasa el CI.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const TOPE_CLAUDE_MD = 12_000
export const TOPE_MEMORY_MD = 20_000 // Claude Code deja de cargar el índice a los 25 KB o 200 líneas.
export const TOPE_PENDIENTES = 30
export const DIAS_ENTRE_REVISIONES = 35
const DOC_REGLAS = 'docs/claude/reglas-vivas.md'

/** Rutas del repo citadas entre comillas invertidas, también dentro de un comando (`node scripts/x.mjs`). No ve bloques de triple comilla. Se saltan patrones, plantillas y lo marcado «(ya no existe)». */
export function rutasCitadas(texto) {
  const out = new Set()
  for (const linea of texto.split(/\r?\n/)) {
    if (/ya no existe/i.test(linea)) continue
    for (const [, tramo] of linea.matchAll(/`([^`]+)`/g)) {
      for (const [, ruta] of tramo.matchAll(/(?:^|[\s"'(])((?:src|docs|scripts|config|\.github|\.claude\/(?:agents|rules|commands))\/[^\s"',:;)]*)/g)) {
        if (!/[<>*{}…$]|\.\.\./.test(ruta)) out.add(ruta)
      }
    }
  }
  return [...out]
}

/** «Fable 5.1» escrito a mano envejece con cada lanzamiento: las reglas nombran la familia. */
export const versionesDeModelo = texto => [...new Set(texto.match(/\b(?:Fable|Opus|Sonnet|Haiku) \d(?:\.\d)?\b/g) ?? [])]

const leer = f => fs.readFileSync(f, 'utf8')
const mds = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => path.join(dir, f)) : [])

export function revisarRepo(raiz) {
  const h = []
  const claude = path.join(raiz, 'CLAUDE.md')
  const peso = Buffer.byteLength(leer(claude).replace(/\r\n/g, '\n'))
  if (peso > TOPE_CLAUDE_MD) h.push(`CLAUDE.md pesa ${peso} bytes (tope ${TOPE_CLAUDE_MD}): mover detalle a docs/claude/ o .claude/rules/`)
  const agentes = mds(path.join(raiz, '.claude/agents'))
  for (const f of [claude, ...agentes, ...mds(path.join(raiz, '.claude/rules')), ...mds(path.join(raiz, 'docs/claude'))]) {
    const rel = path.relative(raiz, f).replaceAll('\\', '/')
    for (const r of rutasCitadas(leer(f))) if (!fs.existsSync(path.join(raiz, r))) h.push(`${rel} cita ${r}, que no existe`)
  }
  for (const f of [claude, ...agentes]) {
    for (const v of versionesDeModelo(leer(f))) h.push(`${path.relative(raiz, f).replaceAll('\\', '/')} fija la versión «${v}»: nombrar solo la familia`)
  }
  return h
}

export function revisarMemoria(dir) {
  const indice = path.join(dir, 'MEMORY.md')
  if (!fs.existsSync(indice)) return []
  const h = []
  const secundario = path.join(dir, 'indice_archivo_proyecto.md')
  const principal = leer(indice)
  const texto = principal + (fs.existsSync(secundario) ? leer(secundario) : '')
  const peso = Buffer.byteLength(principal)
  if (peso > TOPE_MEMORY_MD) h.push(`MEMORY.md pesa ${peso} bytes (tope ${TOPE_MEMORY_MD})`)
  const archivos = fs.readdirSync(dir).filter(f => f.endsWith('.md'))
  const enlazados = new Set([...texto.matchAll(/\]\(([^)\s]+\.md)\)/g)].map(m => m[1]))
  const sueltas = archivos.filter(f => !['MEMORY.md', 'indice_archivo_proyecto.md'].includes(f) && !enlazados.has(f))
  if (sueltas.length) h.push(`${sueltas.length} memorias sin índice: ${sueltas.slice(0, 3).join(', ')}${sueltas.length > 3 ? '…' : ''}`)
  const rotos = [...enlazados].filter(f => !fs.existsSync(path.join(dir, f)))
  if (rotos.length) h.push(`${rotos.length} enlaces rotos en el índice: ${rotos.slice(0, 3).join(', ')}`)
  const pend = path.join(dir, 'project_pendientes_proxima_sesion.md')
  if (fs.existsSync(pend)) {
    const n = leer(pend).trim().split('\n').length
    if (n > TOPE_PENDIENTES) h.push(`los pendientes de la próxima sesión tienen ${n} líneas (tope ${TOPE_PENDIENTES}): reescribir, no agregar capas`)
  }
  return h
}

export function revisionVencida(textoDoc, hoy = new Date()) {
  const m = textoDoc.match(/Última revisión: (\d{4}-\d{2}-\d{2})/)
  if (!m) return `${DOC_REGLAS} no dice «Última revisión: AAAA-MM-DD»`
  const dias = Math.floor((hoy - new Date(`${m[1]}T00:00:00`)) / 864e5)
  return dias > DIAS_ENTRE_REVISIONES ? `la revisión mensual de reglas lleva ${dias} días sin hacerse` : null
}

/** La memoria se guarda por carpeta del repo PRINCIPAL, también cuando se corre desde un worktree. */
function carpetaMemoria(raiz) {
  let principal = raiz
  try {
    principal = path.dirname(path.resolve(raiz, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: raiz, encoding: 'utf8' }).trim()))
  } catch { /* sin git: se usa la raíz */ }
  return path.join(os.homedir(), '.claude', 'projects', principal.replace(/[^a-zA-Z0-9]/g, '-'), 'memory')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const breve = process.argv.includes('--breve')
  try {
    const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    const vencida = revisionVencida(leer(path.join(raiz, DOC_REGLAS)))
    const h = [...(vencida ? [vencida] : []), ...revisarRepo(raiz), ...revisarMemoria(carpetaMemoria(raiz))]
    if (breve) {
      if (h.length) console.log(`🧹 Reglas por ordenar (${h.length}): ${h[0]}. Detalle: node scripts/salud-reglas.mjs`)
    } else {
      console.log(h.length ? h.map(x => `✘ ${x}`).join('\n') : '✔ Reglas y memoria al día')
      process.exitCode = h.length ? 1 : 0
    }
  } catch (e) {
    if (!breve) throw e
  }
}
