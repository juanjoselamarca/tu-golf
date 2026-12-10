// hooks/useHcpDeJuegoDelMatch.ts
//
// El HCP con que cada aprobado juega su match, para la tarjeta del match en Grupos (inbox Juanjo 10-dic e9ac46ab:
// «quién le da palo a quién»). Nada se calcula acá: `hcpDeJuegoDeLosInscritos` corre la MISMA cadena con que la
// tarjeta del grupo puntúa el match. Solo los aprobados: la tarjeta se arma solo con ellos.

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import {
  hcpDeJuegoDeLosInscritos,
  seMuestraHcpDeJuego,
  type HcpDeJuegoDelInscrito,
  type InscritoParaHcpDeJuego,
  type TorneoParaHcpDeJuego,
} from '@/lib/data/tournaments/hcp-de-juego-del-match'
import type { Player, Tournament } from '../types'

/** El HCP de juego de un inscrito; null = no se sabe (aún no se leyó, falló o no está aprobado). */
export type HcpDeJuegoDelMatch = (playerId: string) => HcpDeJuegoDelInscrito | null

/** Lo que decide el HCP del torneo (sin `?` en el tipo del panel: `hcp_pct` y `hoyo_inicio` siempre llegan). */
export function torneoParaHcpDeJuego(t: Tournament): TorneoParaHcpDeJuego {
  return {
    tees: t.tees ?? null,
    hoyo_inicio: t.hoyo_inicio,
    hcp_pct: t.hcp_pct,
    modo_juego: t.modo_juego,
    formato_juego: t.formato_juego ?? null,
    format: t.format ?? null,
    hcp_calc_mode: t.hcp_calc_mode ?? null,
    course_id: t.course_id ?? null,
    hole_count: t.hole_count ?? null,
    date_start: t.date_start ?? null,
  }
}

/** El aprobado con lo que resuelve su tee y su índice. */
export function inscritoParaHcpDeJuego(p: Player): InscritoParaHcpDeJuego {
  return {
    id: p.id,
    user_id: p.user_id ?? null,
    handicap_at_registration: p.handicap_at_registration,
    profiles: p.profiles ? { indice: p.profiles.indice } : null,
    tee_id: p.tee_id ?? null,
    genero: p.genero ?? null,
    categories: p.categories ? { default_tee_color: p.categories.default_tee_color ?? null, gender: p.categories.gender ?? null } : null,
  }
}

/**
 * `null` = no aplica (no es match play neto WHS). Si la lectura falla, cada inscrito da null: se muestra nada antes
 * que un HCP aproximado. Mientras se relee tras un cambio, el inscrito cuyo dato (y el del torneo) no cambió conserva su
 * HCP —el HCP de juego de cada uno depende solo de su tee, su índice y el torneo—; solo el afectado queda en null.
 * Así las tarjetas de Grupos no saltan de alto bajo el pulgar en cada aprobación o cambio de tee (Fable #1084 P2-1).
 */
export function useHcpDeJuegoDelMatch(tournament: Tournament, aprobados: readonly Player[]): HcpDeJuegoDelMatch | null {
  const torneo = torneoParaHcpDeJuego(tournament)
  const aplica = seMuestraHcpDeJuego(torneo)
  // La clave serializa TODO lo que mueve el número: un cambio relee.
  const clave = aplica ? JSON.stringify([torneo, aprobados.map(inscritoParaHcpDeJuego)]) : null
  const [leido, setLeido] = useState<LecturaDelHcp | null>(null)

  useEffect(() => {
    if (clave == null) return
    let vigente = true
    const [t, inscritos] = JSON.parse(clave) as [TorneoParaHcpDeJuego, InscritoParaHcpDeJuego[]]
    hcpDeJuegoDeLosInscritos(createClient(), t, inscritos).then(
      (mapa) => { if (vigente) setLeido({ clave, mapa }) },
      (err) => {
        void captureError(err, { context: 'organizador.hcp-de-juego-del-match', level: 'warning' })
        if (vigente) setLeido({ clave, mapa: null })
      },
    )
    return () => { vigente = false }
  }, [clave])

  return useMemo(() => {
    if (clave == null) return null
    return hcpVigentePorInscrito(clave, leido)
  }, [clave, leido])
}

interface LecturaDelHcp { clave: string; mapa: Map<string, HcpDeJuegoDelInscrito> | null }

/**
 * Qué HCP mostrar con la clave actual y la última lectura. Exportada para el test.
 * - Lectura de esta clave: su mapa (null si falló).
 * - Lectura de una clave vieja: solo los inscritos con el MISMO torneo y el MISMO dato propio conservan su HCP.
 */
export function hcpVigentePorInscrito(clave: string, leido: LecturaDelHcp | null): HcpDeJuegoDelMatch {
  if (!leido?.mapa) return () => null
  const mapa = leido.mapa
  if (leido.clave === clave) return (id) => mapa.get(id) ?? null
  const [torneoAhora, inscritosAhora] = JSON.parse(clave) as [TorneoParaHcpDeJuego, InscritoParaHcpDeJuego[]]
  const [torneoAntes, inscritosAntes] = JSON.parse(leido.clave) as [TorneoParaHcpDeJuego, InscritoParaHcpDeJuego[]]
  if (JSON.stringify(torneoAhora) !== JSON.stringify(torneoAntes)) return () => null
  const antesPorId = new Map(inscritosAntes.map((i) => [i.id, JSON.stringify(i)]))
  const iguales = new Set(inscritosAhora.filter((i) => antesPorId.get(i.id) === JSON.stringify(i)).map((i) => i.id))
  return (id) => (iguales.has(id) ? mapa.get(id) ?? null : null)
}
