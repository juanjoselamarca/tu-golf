'use client'

import { useMemo } from 'react'
import { leerEquiposTomados } from '@/lib/ronda/equipos-tomados'
import { equiposQueNoConfirmanElHoyo, equiposSinParAutomatico } from '@/golf/ronda-libre/anotador-de-equipo'
import type { RondaLibre } from '@/types/ronda'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'

/**
 * Un celular por equipo: el par al pasar de hoyo y al cerrar solo va al equipo que este celular reclamó; los de otro
 * celular y los sin reclamar se editan a mano (un par inventado se vería en la tabla en vivo). `noConfirmanElHoyo`: el
 * par gris del hoyo en pantalla (Siguiente), que además del suyo incluye el equipo sin reclamar que el creador ya anota
 * (uno que liberó). Fuera de «un celular por equipo», los dos son `undefined` (sin cambio).
 */
export function useParAutomaticoDelCelular(input: {
  codigo: string
  unCelularPorEquipo: boolean
  ronda: RondaLibre | null
  teamEquipos: EquipoDelScorer[]
  equiposDeOtroCelular: EquipoDelScorer[]
  authUserId: string | null
}) {
  const { codigo, unCelularPorEquipo, ronda, teamEquipos, equiposDeOtroCelular, authUserId } = input
  const sinParAutomatico = useMemo(
    () => unCelularPorEquipo && ronda ? equiposSinParAutomatico(ronda, [...teamEquipos, ...equiposDeOtroCelular], authUserId) : undefined,
    [unCelularPorEquipo, ronda, teamEquipos, equiposDeOtroCelular, authUserId],
  )
  const noConfirmanElHoyo = useMemo(
    () => unCelularPorEquipo && ronda ? equiposQueNoConfirmanElHoyo(ronda, [...teamEquipos, ...equiposDeOtroCelular], authUserId, leerEquiposTomados(codigo)) : undefined,
    [unCelularPorEquipo, ronda, teamEquipos, equiposDeOtroCelular, authUserId, codigo],
  )
  return { sinParAutomatico, noConfirmanElHoyo }
}
