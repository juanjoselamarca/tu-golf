'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavegarDelMotor, type HoyoCompartido, type MotivoParaNavegar, type NavegarDelMotor, type OpcionesDelMotor } from './navegar-del-motor'

/** Una tarjeta de la salida que ya no se anota en esta pantalla (finalizada aquí o en otro lado, borrada…). */
export interface TarjetaCerrada {
  motivo: MotivoParaNavegar
  /** Adónde iba su motor (el match en la copa, `?match=`): el link «Ver en la copa» y el destino si es la última. */
  destino: string
}

/**
 * ¿Sale de la pantalla cuando el motor de `codigo` quiere navegar? Solo si no queda OTRA tarjeta abierta en la salida
 * (cerrar el Match 3 no saca al anotador del Match 4) o si es por la sesión (`login`: vale para todas).
 * `abiertas`: las de este teléfono sin cerrar (incluidas las «Sin cargar» y las que entregan su cola; sin las ya
 * entregadas a otro teléfono); null mientras no se sabe (cargando): cuentan todas las de la salida.
 */
export function saleDeLaSalida(
  codigos: readonly string[], cerradas: Readonly<Record<string, unknown>>, codigo: string, motivo: MotivoParaNavegar,
  abiertas: readonly string[] | null = null,
): boolean {
  if (motivo === 'login') return true
  return !(abiertas ?? codigos).some(c => c !== codigo && !cerradas[c])
}

/**
 * Sin ninguna tarjeta propia abierta, adónde va la pantalla: al match en la copa (`?match=`) de la primera que se cerró
 * por su cierre (aquí o en otro teléfono). Si ninguna cerró así (todas en otro teléfono, borradas), null: se queda y
 * cada tarjeta dice lo suyo.
 */
export function destinoSinAbiertas(
  codigos: readonly string[], cerradas: Readonly<Record<string, TarjetaCerrada>>, abiertas: readonly string[] | null,
): string | null {
  if (abiertas == null || abiertas.some(c => !cerradas[c])) return null
  for (const c of codigos) {
    const t = cerradas[c]
    if (t && (t.motivo === 'cierre' || t.motivo === 'ronda_cerrada')) return t.destino
  }
  return null
}

/**
 * El orden en que se montan los motores (`ConMotores`, un eslabón por tarjeta): el de antes y las nuevas al final.
 * Así sumar una tarjeta a la salida (traspaso hacia este teléfono) no remonta a las que ya están; la pantalla las
 * muestra en el orden de salida igual. Sin cambios, la misma referencia.
 */
export function ordenDeMontaje(antes: readonly string[], codigos: readonly string[]): readonly string[] {
  const siguen = antes.filter(c => codigos.includes(c))
  const nuevas = codigos.filter(c => !antes.includes(c))
  if (nuevas.length === 0 && siguen.length === antes.length) return antes
  return [...siguen, ...nuevas]
}

/** El hoyo más temprano (en orden de juego) entre los de las tarjetas; sin ninguno, null. */
export function hoyoMasTemprano(semillas: ReadonlyArray<{ hoyo: number; orden: readonly number[] }>): number | null {
  let mejor: { hoyo: number; idx: number } | null = null
  for (const s of semillas) {
    const idx = s.orden.indexOf(s.hoyo)
    const i = idx < 0 ? Number.MAX_SAFE_INTEGER : idx
    if (!mejor || i < mejor.idx) mejor = { hoyo: s.hoyo, idx: i }
  }
  return mejor?.hoyo ?? null
}

/**
 * Lo que comparten los motores de la salida (`ScorerDeLaSalida`: copa o parejas): UN hoyo en pantalla y UNA salida de la
 * pantalla. Cada motor recibe sus opciones (estables por código): su `navegar` marca la tarjeta como cerrada y solo
 * navega si es la última abierta; `hoyo.sembrar` lleva al hoyo más temprano que falte entre las abiertas, hasta que el
 * anotador toca algo (`marcarInteraccion`).
 */
export function useCoordinacionDeLaSalida(codigos: readonly string[]) {
  const navegarDeVerdad = useNavegarDelMotor()
  // Por ref: el navegar de cada tarjeta es estable aunque cambie el router (sus efectos no se repiten).
  const navegarRef = useRef(navegarDeVerdad)
  navegarRef.current = navegarDeVerdad
  const [cerradas, setCerradas] = useState<Record<string, TarjetaCerrada>>({})
  const cerradasRef = useRef(cerradas)
  const codigosRef = useRef(codigos)
  codigosRef.current = codigos
  const [hoyo, setHoyo] = useState(1)
  const semillas = useRef<Record<string, { hoyo: number; orden: readonly number[] }>>({})
  const tocada = useRef(false)
  const [abiertas, setAbiertas] = useState<readonly string[] | null>(null)
  const abiertasRef = useRef(abiertas)
  const salio = useRef(false)

  const reubicar = useCallback((soloEstas?: readonly string[]) => {
    if (tocada.current) return
    const abiertas = codigosRef.current.filter(c => !cerradasRef.current[c] && (!soloEstas || soloEstas.includes(c)))
    const h = hoyoMasTemprano(abiertas.map(c => semillas.current[c]).filter(Boolean))
    if (h != null) setHoyo(h)
  }, [])

  const navegarDe = useMemo(() => {
    const cache = new Map<string, NavegarDelMotor>()
    return (codigo: string): NavegarDelMotor => {
      let f = cache.get(codigo)
      if (!f) {
        f = (a, como) => {
          const sale = saleDeLaSalida(codigosRef.current, cerradasRef.current, codigo, como.motivo, abiertasRef.current)
          if (como.motivo !== 'login') {
            cerradasRef.current = { ...cerradasRef.current, [codigo]: { motivo: como.motivo, destino: a } }
            setCerradas(cerradasRef.current)
          }
          if (sale && !salio.current) { salio.current = true; navegarRef.current(a, como) }
        }
        cache.set(codigo, f)
      }
      return f
    }
  }, [])

  const sembrarDe = useMemo(() => {
    const cache = new Map<string, HoyoCompartido['sembrar']>()
    return (codigo: string) => {
      let f = cache.get(codigo)
      if (!f) {
        f = (h, orden) => { semillas.current[codigo] = { hoyo: h, orden }; reubicar() }
        cache.set(codigo, f)
      }
      return f
    }
  }, [reubicar])

  const opcionesDe = useCallback((codigo: string): OpcionesDelMotor => ({
    navegar: navegarDe(codigo),
    hoyo: { actual: hoyo, set: setHoyo, sembrar: sembrarDe(codigo) },
  }), [navegarDe, sembrarDe, hoyo])

  /**
   * El anotador tocó algo (o la pantalla ya ubicó el hoyo al abrir): desde ahora el hoyo lo mueve solo él (y
   * «Siguiente»); una tarjeta que se suma después no lo mueve.
   */
  const marcarInteraccion = useCallback(() => { tocada.current = true }, [])

  /** La pantalla informa qué tarjetas anota este teléfono ahora (null: todavía cargando). */
  const informarAbiertas = useCallback((lista: readonly string[] | null) => {
    const igual = lista === abiertasRef.current || (lista && abiertasRef.current && lista.join() === abiertasRef.current.join())
    if (igual) return
    abiertasRef.current = lista
    setAbiertas(lista)
  }, [])

  // Ninguna tarjeta propia abierta (la otra pasó a otro teléfono o no carga) y alguna se cerró por su cierre: al match
  // en la copa. Antes, cerrar el Match 3 con el 4 abierto no sacaba; si después el 4 se va, la pantalla no queda vacía.
  useEffect(() => {
    if (salio.current) return
    const destino = destinoSinAbiertas(codigosRef.current, cerradas, abiertas)
    if (destino) { salio.current = true; navegarRef.current(destino, { motivo: 'cierre' }) }
  }, [abiertas, cerradas])

  return { cerradas, opcionesDe, marcarInteraccion, informarAbiertas, reubicar, hoyo, setHoyo }
}
