import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  CLAVE_PANTALLA_NUEVA_RONDA, DOS_PASOS_COMPLETA, esClaveDeInterruptor, esValorDeInterruptor, pantallaHabilitada, pantallaOApagado,
  VALORES_DE_LA_PANTALLA,
} from './interruptores'

describe('interruptores — la lista canónica', () => {
  it('reconoce la clave y sus valores, y nada más', () => {
    expect(esClaveDeInterruptor(CLAVE_PANTALLA_NUEVA_RONDA)).toBe(true)
    for (const c of ['otra', 'toString', 'constructor', '__proto__', '', null, undefined, 1, ['pantalla_nueva_ronda']]) {
      expect(esClaveDeInterruptor(c), String(c)).toBe(false)
    }
    for (const v of VALORES_DE_LA_PANTALLA) expect(esValorDeInterruptor(CLAVE_PANTALLA_NUEVA_RONDA, v)).toBe(true)
    for (const v of ['encendido', 'TODOS', '', null, undefined, true]) {
      expect(esValorDeInterruptor(CLAVE_PANTALLA_NUEVA_RONDA, v), String(v)).toBe(false)
    }
  })

  it.each([undefined, null, '', 'encendido', 'Todos', 1, true, {}, ['todos']])('un valor desconocido (%s) es apagado', v => {
    expect(pantallaOApagado(v)).toBe('apagado')
  })

  it('un valor conocido se respeta', () => {
    expect(VALORES_DE_LA_PANTALLA.map(pantallaOApagado)).toEqual(['apagado', 'a_pedido', 'todos'])
  })
})

describe('pantallaHabilitada — «todos» espera a que la pantalla esté completa', () => {
  it('sin completar deja todo menos «todos»; completa, todo', () => {
    expect(VALORES_DE_LA_PANTALLA.filter(v => pantallaHabilitada(v, false))).toEqual(['apagado', 'a_pedido'])
    expect(VALORES_DE_LA_PANTALLA.filter(v => pantallaHabilitada(v, true))).toEqual(['apagado', 'a_pedido', 'todos'])
  })

  it('por defecto manda la constante', () => {
    expect(pantallaHabilitada('todos')).toBe(DOS_PASOS_COMPLETA)
  })

  // Centinela: habilitar «todos» es una decisión, no un cambio de paso. Quien ponga la constante en `true` (etapa 7 de
  // docs/plans/2027-01-01-nueva-ronda-dos-pasos.md) borra este test DESPUÉS de cerrar sus pendientes
  // (.claude/estado/nueva-ronda-etapa3.md): que el paso 2 cree la ronda con cualquier formato, el cambio tardío de
  // variante (desmonta la clásica y se pierde lo escrito), los «atrás» muertos tras recargar y la variante decidida con
  // un token vencido. Y los de la revisión de la etapa 4: (a) `loginUrl` pierde `?pantalla=dos-pasos`; (b) la
  // medianoche: «Hoy» se fija al abrir (`hoy = new Date()` en `BaldosasFechaYSalida`); (c) la tarjeta de la cancha muestra el nombre oficial del club también en
  // clubes con varios recorridos y en «Recientes» (hoy `CourseSelector` entrega solo el recorrido, o «Los Leones» recortado).
  // De la revisión de la etapa 5, el Rojo solo de damas: (a) la clásica no filtra el Rojo elegido a mano para un varón (la
  // de dos pasos sí); (b) con género desconocido se ofrece «Rojo · Damas», y un recordado sin género hereda el Rojo de la
  // ronda: falta la decisión de producto.
  it('la pantalla de dos pasos todavía no está completa', () => {
    expect(DOS_PASOS_COMPLETA).toBe(false)
  })
})

describe('interruptores — la migración dice lo mismo que la lista', () => {
  const sql = readFileSync('supabase/migrations/20270101120000_interruptores.sql', 'utf8').replace(/^--.*$/gm, '')

  it('el CHECK acepta exactamente los valores de la lista', () => {
    const check = /CHECK \(clave <> '(\w+)' OR valor IN \(([^)]*)\)\)/.exec(sql)
    expect(check?.[1]).toBe(CLAVE_PANTALLA_NUEVA_RONDA)
    expect(check?.[2].split(',').map(v => v.trim().replaceAll("'", ''))).toEqual([...VALORES_DE_LA_PANTALLA])
  })

  it('nace apagado y volver a correrla no pisa el valor puesto', () => {
    expect(sql).toMatch(/INSERT INTO public\.interruptores \(clave, valor\) VALUES \('pantalla_nueva_ronda', 'apagado'\)\s+ON CONFLICT \(clave\) DO NOTHING;/)
  })

  it('es privada: RLS activa, sin políticas ni permisos para anon o authenticated', () => {
    expect(sql).toMatch(/ALTER TABLE public\.interruptores ENABLE ROW LEVEL SECURITY;/)
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.interruptores FROM PUBLIC, anon, authenticated;/)
    expect(sql).not.toMatch(/CREATE POLICY/i)
    expect([...sql.matchAll(/GRANT (.*) ON TABLE .* TO (.*);/g)].map(g => g.slice(1))).toEqual([['SELECT, INSERT, UPDATE, DELETE', 'service_role']])
  })
})
