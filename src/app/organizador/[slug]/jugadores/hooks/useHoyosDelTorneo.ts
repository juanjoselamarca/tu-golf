'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { resolveFormatoJuego } from '@/golf/formats'
import { opcionDeHoyosActual, opcionesDeHoyosDelTorneo, type OpcionDeHoyos } from '@/golf/torneo/opciones-de-hoyos'
import { estructuraDelTorneoBloqueada, guardarHoyosDelTorneo } from '@/lib/data/tournaments/editar-torneo'
import type { Tournament } from '../types'

/**
 * El selector «Hoyos» de Preparar: las mismas opciones, el mismo bloqueo y el mismo guardado que «Editar torneo»
 * (solo en borrador). Elegir guarda al tiro y refresca el panel; si la base lo rechaza, vuelve a lo que estaba.
 */
export function useHoyosDelTorneo(tournament: Tournament, status: string) {
  const router = useRouter()
  const formato = resolveFormatoJuego(tournament)
  const opciones = opcionesDeHoyosDelTorneo(formato)
  const guardada = opcionDeHoyosActual(tournament.hole_count, tournament.hoyo_inicio, formato)
  const [elegida, setElegida] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bloqueado = estructuraDelTorneoBloqueada(status)

  const actual = opciones.find((o) => o.valor === (elegida ?? guardada.valor)) ?? guardada

  async function elegir(o: OpcionDeHoyos) {
    if (bloqueado || guardando || o.valor === actual.valor) return
    setError(null)
    setElegida(o.valor)
    setGuardando(true)
    const resultado = await guardarHoyosDelTorneo(createClient(), tournament.id, { holeCount: o.holeCount, hoyoInicio: o.hoyoInicio, format: formato })
    setGuardando(false)
    if (resultado !== 'ok') {
      setElegida(null)
      // Con golpes anotados reintentar no sirve: se dice por qué no cambia.
      setError(resultado === 'con-golpes' ? 'Ya hay golpes anotados: los hoyos no se pueden cambiar.' : 'No pudimos cambiar los hoyos. Intenta nuevamente.')
      return
    }
    router.refresh()
  }

  return { opciones, actual, bloqueado, guardando, error, elegir }
}
