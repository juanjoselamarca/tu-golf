'use client'

import { useCallback, useState } from 'react'
import type React from 'react'
import { createClient } from '@/lib/supabase'
import { addToast } from '@/hooks/useToast'
import { haptic } from '@/lib/ronda/helpers'
import { escribirHandicapDeEquipo } from '@/lib/data/ronda-libre-anotador'
import {
  equiposSinHandicapDeClub,
  esHandicapDeClubValido,
  handicapDeClubDesdeTexto,
  handicapDeClubMaximo,
  textoDeHandicapDeClub,
} from '@/golf/ronda-libre/equipos-de-club'
import { textoCampoHandicap } from '@/golf/handicap-index-range'
import { puedeEscribirHandicapDeClub } from '@/golf/ronda-libre/anotador-de-equipo'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { RondaLibre } from '@/types/ronda'

/** Por qué se abrió la hoja: el anotador quiso escribirlo/cambiarlo, o un cierre lo pidió. */
export type MotivoHojaDeHandicap = 'editar' | 'falta'

export interface HandicapDeEquipo {
  /** El equipo cuya hoja está abierta (null = cerrada). */
  equipo: EquipoDelScorer | null
  motivo: MotivoHojaDeHandicap
  texto: string
  setTexto: (crudo: string) => void
  /** Lo que se escribió no vale (fuera de rango, decimal) o el servidor lo rechazó: la frase para la hoja. */
  error: string | null
  /** Hay un número válido para guardar. */
  listo: boolean
  guardando: boolean
  /** Tope de esta ronda (2 por hoyo: 36 en 18, 18 en 9). */
  maximo: number
  /** ¿Este celular puede escribir el hándicap de ese equipo? (espejo del permiso de la RPC) */
  puedeEscribir: (equipo: EquipoDelScorer) => boolean
  abrir: (equipo: EquipoDelScorer, motivo?: MotivoHojaDeHandicap) => void
  cerrar: () => void
  guardar: () => Promise<void>
  /**
   * Antes de cerrar (Finalizar, «Terminar mi equipo»): si a alguno de `equipos` le falta el hándicap, abre su hoja (si
   * este celular lo escribe) o avisa quién lo escribe. `true` = falta alguno y el cierre no sigue.
   */
  pedirSiFalta: (equipos: readonly EquipoDelScorer[]) => boolean
}

/** Copy del aviso cuando el hándicap que falta lo escribe otro celular. */
export function avisoFaltaHandicapDeOtro(nombre: string): string {
  return `Falta el hándicap de ${nombre}: lo escribe quien lo anota.`
}

/** Copy del rango, en la hoja. */
export function avisoRangoDeHandicap(maximo: number): string {
  return `Va de 0 a ${maximo}, sin decimales.`
}

/**
 * Hándicap del club de un equipo de club, escrito en la ronda (plan docs/plans/2026-11-28-hcp-equipo-de-club-despues.md):
 * en neto el equipo se crea sin él (el club no lo da al salir) y juega en gross con «Poner hándicap» hasta que se
 * escribe. Se escribe o se corrige en cualquier momento desde la tarjeta; Finalizar y «Terminar mi equipo» lo exigen
 * (`pedirSiFalta`). No va a la cola sin señal: la RPC no se encola, el número queda en el campo y se reintenta. El poll
 * del scorer (`useRondaGrupoData.aplicarMetadatos`) trae el número que escribió otro celular.
 */
export function useHandicapDeEquipo(input: {
  ronda: RondaLibre | null
  codigo: string
  authUserId: string | null
  setTeamEquipos: React.Dispatch<React.SetStateAction<EquipoDelScorer[]>>
  /** Relee la ronda tras guardar (ok) o cuando el servidor dice que este celular ya no escribe ese equipo. */
  recargar: () => Promise<void>
}): HandicapDeEquipo {
  const { ronda, codigo, authUserId, setTeamEquipos, recargar } = input
  const [equipo, setEquipo] = useState<EquipoDelScorer | null>(null)
  const [motivo, setMotivo] = useState<MotivoHojaDeHandicap>('editar')
  const [texto, setTextoCrudo] = useState('')
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const maximo = handicapDeClubMaximo(ronda?.holes ?? 18)
  const numero = handicapDeClubDesdeTexto(texto)
  const valido = esHandicapDeClubValido(numero, ronda?.holes ?? 18)
  // Vacío no es error (todavía no escribe); un número fuera de rango sí, con su frase.
  const error = errorServidor ?? (numero != null && !valido ? avisoRangoDeHandicap(maximo) : null)

  const puedeEscribir = useCallback(
    (e: EquipoDelScorer) => !!ronda && puedeEscribirHandicapDeClub(ronda, e, authUserId),
    [ronda, authUserId],
  )

  const abrir = useCallback((e: EquipoDelScorer, m: MotivoHojaDeHandicap = 'editar') => {
    setEquipo(e)
    setMotivo(m)
    setTextoCrudo(textoCampoHandicap(e.handicap_equipo))
    setErrorServidor(null)
  }, [])

  const cerrar = useCallback(() => {
    if (guardando) return
    setEquipo(null)
    setErrorServidor(null)
  }, [guardando])

  const setTexto = useCallback((crudo: string) => {
    setTextoCrudo(textoDeHandicapDeClub(crudo))
    setErrorServidor(null)
  }, [])

  const guardar = async () => {
    if (!equipo || guardando || !valido || numero == null) return
    setGuardando(true)
    try {
      const r = await escribirHandicapDeEquipo(createClient(), codigo, equipo.id, numero)
      if (r.estado === 'ok') {
        const h = r.handicap
        setTeamEquipos(prev => prev.map(e => (e.id === equipo.id ? { ...e, handicap_equipo: h, handicap_equipo_juego: h } : e)))
        haptic(20)
        setEquipo(null)
        // Una relectura de fondo que salió antes de guardar traería el número viejo (corregir 9 → 12) y la copia local
        // quedaría atrasada: se relee DESPUÉS de la escritura (Fable 2ª vuelta).
        void recargar()
        return
      }
      setErrorServidor(r.mensaje)
      haptic([30, 60, 30])
      if (r.motivo === 'sin_permiso') void recargar()
    } finally {
      setGuardando(false)
    }
  }

  const pedirSiFalta = (equipos: readonly EquipoDelScorer[]): boolean => {
    if (!ronda) return false
    const faltan = equiposSinHandicapDeClub(equipos, ronda.modo_juego)
    if (faltan.length === 0) return false
    const propio = faltan.find(puedeEscribir)
    if (propio) {
      abrir(propio, 'falta')
    } else {
      addToast({ type: 'error', title: avisoFaltaHandicapDeOtro(faltan[0].nombre), duration: 8000 })
    }
    haptic([30, 60, 30])
    return true
  }

  return {
    equipo, motivo, texto, setTexto, error, listo: valido, guardando, maximo,
    puedeEscribir, abrir, cerrar, guardar, pedirSiFalta,
  }
}
