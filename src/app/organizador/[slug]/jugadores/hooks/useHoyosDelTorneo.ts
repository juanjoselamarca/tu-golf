'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { resolveFormatoJuego } from '@/golf/formats'
import { MOTIVO_FIJO_POR_TARJETAS, motivoDeLosHoyosFijos, type GruposConTarjeta } from '@/golf/torneo/edicion-del-torneo'
import { opcionDeHoyosActual, opcionesDeHoyosDelTorneo, type OpcionDeHoyos } from '@/golf/torneo/opciones-de-hoyos'
import { estructuraDelTorneoBloqueada, guardarHoyosDelTorneo, type ResultadoDeGuardarHoyos } from '@/lib/data/tournaments/editar-torneo'
import type { Tournament } from '../types'

// Con golpes o tarjetas armadas reintentar no sirve: se dice por qué no cambia.
const MENSAJE_DE_HOYOS_NO_GUARDADOS: Record<Exclude<ResultadoDeGuardarHoyos, 'ok'>, string> = {
  'con-golpes': 'Ya hay golpes anotados: los hoyos no se pueden cambiar.',
  'con-tarjetas': MOTIVO_FIJO_POR_TARJETAS,
  rechazado: 'No pudimos cambiar los hoyos. Intenta nuevamente.',
}

/** Los grupos del panel: 'cargando' mientras se leen; null si la lectura falló. */
export type GruposDelSelectorDeHoyos = GruposConTarjeta | 'cargando'

/**
 * El selector «Hoyos» de Preparar: las mismas opciones, el mismo bloqueo y el mismo guardado que «Editar torneo»
 * (solo en borrador y sin tarjetas armadas por un inicio que falló a medias). Elegir guarda al tiro y refresca el
 * panel; si la base lo rechaza, vuelve a lo que estaba. Mientras los grupos se leen queda fijo, sin motivo.
 */
export function useHoyosDelTorneo(tournament: Tournament, status: string, grupos: GruposDelSelectorDeHoyos) {
  const router = useRouter()
  const formato = resolveFormatoJuego(tournament)
  const opciones = opcionesDeHoyosDelTorneo(formato)
  const guardada = opcionDeHoyosActual(tournament.hole_count, tournament.hoyo_inicio, formato)
  const [elegida, setElegida] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cargando = grupos === 'cargando'
  const deLosGrupos = cargando ? null : grupos
  const bloqueado = cargando || estructuraDelTorneoBloqueada(status, false, deLosGrupos)
  const motivo = bloqueado && !cargando ? motivoDeLosHoyosFijos(status, false, deLosGrupos) : null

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
      setError(MENSAJE_DE_HOYOS_NO_GUARDADOS[resultado])
      return
    }
    router.refresh()
  }

  return { opciones, actual, bloqueado, motivo, guardando, error, elegir }
}
