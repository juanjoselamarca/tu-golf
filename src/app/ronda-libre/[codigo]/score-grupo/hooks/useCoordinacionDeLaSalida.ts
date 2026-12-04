'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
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
 */
export function saleDeLaSalida(
  codigos: readonly string[], cerradas: Readonly<Record<string, unknown>>, codigo: string, motivo: MotivoParaNavegar,
): boolean {
  if (motivo === 'login') return true
  return !codigos.some(c => c !== codigo && !cerradas[c])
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
 * Lo que comparten los motores de la salida de la copa (`ScorerDeSalidaDeCopa`): UN hoyo en pantalla y UNA salida de la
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
          const sale = saleDeLaSalida(codigosRef.current, cerradasRef.current, codigo, como.motivo)
          if (como.motivo !== 'login') {
            cerradasRef.current = { ...cerradasRef.current, [codigo]: { motivo: como.motivo, destino: a } }
            setCerradas(cerradasRef.current)
          }
          if (sale) navegarRef.current(a, como)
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

  /** El anotador tocó algo: desde ahora el hoyo lo mueve solo él (y «Siguiente»). */
  const marcarInteraccion = useCallback(() => { tocada.current = true }, [])

  return { cerradas, opcionesDe, marcarInteraccion, reubicar, hoyo, setHoyo }
}
