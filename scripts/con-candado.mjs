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
// `node <script>` va sin shell (process.execPath y los argumentos tal cual: nada que citar ni que cmd reinterprete,
// como `|` en `npm test -- -t "a|b"`). Otro comando va por la shell sin tocar.
const [cmd, ...resto] = comando
const r = cmd === 'node'
  ? spawnSync(process.execPath, resto, { stdio: 'inherit', env: process.env })
  : spawnSync(comando.join(' '), { shell: true, stdio: 'inherit', env: process.env })
if (r.error) console.error(`con-candado: no se pudo lanzar «${cmd}»: ${r.error.message}`)
// Sin status (no arrancó o lo mató una señal) es falla: nunca un verde falso.
process.exit(r.status ?? 1)
