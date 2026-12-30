// El importador sigue el tema y la escala de DESIGN.md (§4, §13).
// 30-dic-2026: con blancos translúcidos fijos, en tema claro no se veían el dibujo de garmin.com ni el botón «Guardar»
// del tee, y la tarjeta por revisar tenía textos de 8 a 12 px.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const DIR = join(process.cwd(), 'src/components/import')
/** La pantalla del teléfono dibujado es oscura en los dos temas, y sus letras son parte del dibujo. */
const APARATO = 'IlustracionesTelefono.tsx'
/** Letras dentro de un dibujo `aria-hidden`: no son texto que haya que leer. */
const DIBUJOS = [APARATO, 'IlustracionesWeb.tsx']

const archivos = readdirSync(DIR, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('.tsx') && !f.includes('.test.'))
  .map(f => ({ f, codigo: readFileSync(join(DIR, f), 'utf8') }))

const lineasCon = (re: RegExp, menos: string[]) => archivos
  .filter(({ f }) => !menos.some(m => f.endsWith(m)))
  .flatMap(({ f, codigo }) => codigo.split('\n').flatMap((l, i) => (re.test(l) ? [`${f}:${i + 1} ${l.trim()}`] : [])))

describe('importador de rondas: tema y escala', () => {
  it('encuentra los archivos que revisa', () => {
    expect(archivos.length).toBeGreaterThanOrEqual(10)
  })

  it('no fija blancos translúcidos ni degradados: en claro desaparecen', () => {
    expect(lineasCon(/rgba\(255, ?255, ?255|gradient\(|#fff\b/, [APARATO])).toEqual([])
  })

  it('ningún texto baja del piso de 13 px', () => {
    expect(lineasCon(/fontSize: '?(\d|1[0-2])(px)?'?\D/, DIBUJOS)).toEqual([])
  })

  it('los números no van en mono', () => {
    expect(lineasCon(/DM Mono|dm-mono/, [])).toEqual([])
  })
})
