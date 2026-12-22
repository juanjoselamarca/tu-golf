/**
 * Corre un comando pesado con el candado del PC tomado (scripts/lib/candado-pesado.mjs).
 * Uso: node scripts/con-candado.mjs <etiqueta> -- <comando...>
 */
import { spawnSync } from 'node:child_process'
import { tomarCandado } from './lib/candado-pesado.mjs'

const corte = process.argv.indexOf('--')
const etiqueta = process.argv[2]
const comando = corte > 0 ? process.argv.slice(corte + 1) : []
if (!etiqueta || corte !== 3 || comando.length === 0) {
  console.error('uso: node scripts/con-candado.mjs <etiqueta> -- <comando...>')
  process.exit(2)
}
tomarCandado(etiqueta)
// Con shell (next/vitest son .cmd en Windows): los argumentos con espacios o comillas van citados.
const citar = a => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)
const { status, signal } = spawnSync(comando.map(citar).join(' '), { shell: true, stdio: 'inherit', env: process.env })
process.exit(status ?? (signal ? 1 : 0))
