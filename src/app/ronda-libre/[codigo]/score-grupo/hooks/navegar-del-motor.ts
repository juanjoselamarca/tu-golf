'use client'

import { useMemo, useRef } from 'react'
import type React from 'react'
import { useRouter } from 'next/navigation'

/**
 * Por qué un motor de tarjeta (`useMotorDeTarjeta`) quiere salir de su pantalla. En la salida de la copa (dos matches en
 * una pantalla) el contenedor decide con el motivo: cerrar UNA tarjeta no puede sacar al anotador de la otra.
 * - `cierre`: Finalizar terminó (va al resultado o al match en la copa).
 * - `ronda_cerrada`: la cerró otro teléfono, o se abrió ya cerrada.
 * - `redirigir`: este teléfono no anota esta tarjeta (va a la vista que le corresponde).
 * - `borrada` / `descartada`: la ronda ya no existe.
 * - `equipo`: un celular por equipo (no se usa en la copa).
 * - `login`: sin sesión y sin copia local: siempre navega (vale para todas las tarjetas del teléfono).
 */
export type MotivoParaNavegar = 'cierre' | 'ronda_cerrada' | 'redirigir' | 'borrada' | 'descartada' | 'equipo' | 'login'

export type NavegarDelMotor = (a: string, como: { motivo: MotivoParaNavegar; reemplazar?: boolean }) => void

/**
 * La única puerta de salida de los hooks del scorer de grupo: sin `inyectado`, el router de siempre (push, o replace
 * si se pide). Con `inyectado` (la copa), decide quien monta el motor. Ningún hook de `score-grupo/hooks` usa el router
 * directo: así un motor nunca navega por encima del otro.
 */
export function useNavegarDelMotor(inyectado?: NavegarDelMotor): NavegarDelMotor {
  // El router por ref: el navegar por defecto es estable aunque cambie la identidad del router (los efectos de carga
  // que dependen de él no se repiten en cada render).
  const router = useRouter()
  const routerRef = useRef(router)
  routerRef.current = router
  return useMemo<NavegarDelMotor>(
    () => inyectado ?? ((a, { reemplazar }) => { if (reemplazar) routerRef.current.replace(a); else routerRef.current.push(a) }),
    [inyectado],
  )
}

/**
 * Hoyo en pantalla compartido por varios motores (la salida de la copa): uno solo para todas las tarjetas.
 * `sembrar`: el hoyo con que abre una tarjeta (`hoyoInicial`) y su orden de juego; quien reparte elige el más temprano.
 */
export interface HoyoCompartido {
  actual: number
  set: React.Dispatch<React.SetStateAction<number>>
  sembrar: (hoyo: number, ordenHoyos: readonly number[]) => void
}

/** Cómo se monta un motor. Sin opciones (el scorer de siempre): hoyo propio y el router. */
export interface OpcionesDelMotor {
  hoyo?: HoyoCompartido
  navegar?: NavegarDelMotor
}
