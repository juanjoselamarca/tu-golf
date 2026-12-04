import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRefreshOnResume } from '@/hooks/ronda/useRefreshOnResume'
import { addToast } from '@/hooks/useToast'
import { leerAnotadorVigente, type AnotadorVigente } from '@/lib/data/anotador-de-tarjeta'
import { leerNombresDePerfilCon } from '@/lib/data/nombres-de-perfil-lectura'
import { estadoDelAnotador, soloLaAnotaSuAnotador, type EstadoDelAnotador } from '@/golf/ronda-libre/permisos'
import { NOMBRE_ANOTADOR_GENERICO, nombreDelAnotadorDelCelular } from '@/golf/ronda-libre/anotador-de-equipo'
import {
  entregoTardios, hayPendientes, leerRechazados, olvidarEntregaTardia, recordarTurnoDelAnotador, turnoDeLaCola,
} from '@/lib/ronda/score-storage'
import type { RondaLibre } from '@/types/ronda'

/** Cada cuánto el scorer pregunta quién anota la tarjeta (sin Realtime: incidente Los Leones 04-oct). */
export const SONDEO_ANOTADOR_MS = 20_000

/** Volvió a anotarla (A→B→A) tras entregar golpes como tardíos: sin esto desaparecían sin aviso. */
export const AVISO_TARDIOS_AL_VOLVER = 'Lo que anotaste sin señal lo revisa el organizador.'

/** Si no se sabe el nombre del nuevo anotador. */
export const NOMBRE_OTRO_ANOTADOR = 'otra persona'

export interface AnotadorDeLaTarjeta {
  /** 'anota' fuera de una tarjeta de torneo con un anotador (ronda libre, Timba): nada cambia. */
  estado: EstadoDelAnotador
  /** Quién anota ahora la tarjeta (para «Esta tarjeta ahora la anota {nombre}»). */
  nombre: string
  /** Este teléfono entregó golpes que el servidor guardó como tardíos (los revisa el organizador). */
  entrego: boolean
  /** Golpes que el servidor no tomó (tarjeta ajena, rechazo firme) y quedaron guardados en este teléfono. */
  apartados: boolean
  /** Turno vigente de la tarjeta según este teléfono (`null` fuera de una tarjeta de torneo con anotador). */
  turno: number | null
  /**
   * Sello del servidor de los tardíos que usó el organizador (`COLUMNA_SELLO_TARDIOS`), según el último sondeo; `null`
   * fuera de una tarjeta de torneo, sin sondeo todavía o si nunca se usó nada.
   */
  selloTardios: string | null
  /** Relee el anotador ya (el servidor acaba de decir que la tarjeta la anota otro). */
  releer: () => void
}

/** En qué va la entrega de lo que quedó en este teléfono cuando la tarjeta ya no es suya (`TarjetaEnOtroTelefono`). */
export type EntregaDeLaTarjeta = 'enviando' | 'sin_senal' | 'sin_sesion' | 'ronda_cerrada' | 'entregada'

/**
 * Con la cola entregándose, qué le falta: la ronda cerrada (P0002 corta los reintentos: estado final) gana a la
 * sesión perdida, y esa a la falta de señal. Sin cola, entregada.
 */
export function entregaDeLaTarjeta(i: { entregando: boolean; sinEnviar: boolean; sesionPerdida: boolean; rondaCerrada: boolean }): EntregaDeLaTarjeta {
  if (!i.entregando) return 'entregada'
  if (i.rondaCerrada) return 'ronda_cerrada'
  if (i.sesionPerdida) return 'sin_sesion'
  if (i.sinEnviar) return 'sin_senal'
  return 'enviando'
}

/**
 * Quién anota la tarjeta de torneo que tiene abierta este scorer (migración 20261201100000). El organizador puede
 * pasarla a otro teléfono en plena ronda: este sondea cada 20 s y al volver a la app, recuerda el turno vigente
 * (los golpes nuevos viajan con él) y dice si este teléfono anota, entrega lo que le quedó o ya no anota.
 */
/**
 * El turno con que se anotan los golpes de esta pantalla: el vigente, salvo que la pantalla pintada sea de un turno
 * anterior (A→B→A todavía sin repintar). Entonces el de la pantalla: lo que se toque o se finalice sobre ella es de
 * antes, viaja con el turno viejo y el servidor lo guarda como tardío en vez de pisar lo que anotó el otro.
 */
export function turnoConQueSeAnota(vigente: number | null, pintado: number | null | undefined): number | null {
  if (vigente == null) return null
  return pintado != null && vigente > pintado ? pintado : vigente
}

export function useAnotadorVigente(input: {
  ronda: RondaLibre | null
  codigo: string
  userId: string | null
  /** Turno de la ronda que está pintada en pantalla (`useRondaGrupoData.turnoPintado`). */
  turnoPintado?: number | null
}): AnotadorDeLaTarjeta {
  const { ronda, codigo, userId, turnoPintado = null } = input
  const conAnotador = soloLaAnotaSuAnotador(ronda)
  const rondaId = ronda?.id ?? null
  const [vigente, setVigente] = useState<AnotadorVigente | null>(null)
  const [nombresDePerfil, setNombresDePerfil] = useState<Record<string, string>>({})
  const [, setTic] = useState(0)

  // La ronda (fresca o del respaldo) trae su turno; el sondeo lo pisa con el último que contestó el servidor.
  const turnoDeLaRonda = conAnotador ? (ronda?.anotador_turno ?? 0) : null
  useEffect(() => { setVigente(null) }, [rondaId])
  useEffect(() => {
    const turnoVigente = vigente && turnoDeLaRonda != null ? Math.max(vigente.anotador_turno, turnoDeLaRonda) : turnoDeLaRonda
    recordarTurnoDelAnotador(codigo, turnoConQueSeAnota(turnoVigente, turnoPintado))
  }, [codigo, conAnotador, turnoDeLaRonda, vigente, turnoPintado])

  const enCurso = useRef(false)
  const releer = useCallback(() => {
    if (!conAnotador || !rondaId || enCurso.current) return
    enCurso.current = true
    void leerAnotadorVigente(createClient(), rondaId).then(v => {
      enCurso.current = false
      if (v) setVigente(v)
      // Sin respuesta: queda lo que se sabía; igual se recalcula (la cola pudo vaciarse entre tanto).
      setTic(t => t + 1)
    })
  }, [conAnotador, rondaId])

  useEffect(() => {
    if (!conAnotador) return
    releer()
    const id = setInterval(releer, SONDEO_ANOTADOR_MS)
    return () => clearInterval(id)
  }, [conAnotador, releer])
  useRefreshOnResume(releer, conAnotador)

  // El turno solo sube: gana la lectura más nueva (el sondeo o una recarga de la ronda).
  const usarVigente = !!ronda && !!vigente && vigente.anotador_turno >= (ronda.anotador_turno ?? 0)
  const tarjeta = ronda && vigente && usarVigente ? { ...ronda, ...vigente } : ronda
  const estado = estadoDelAnotador(tarjeta, userId, turnoDeLaCola(codigo), hayPendientes(codigo))
  const anotadorId = tarjeta?.admin_user_id ?? null

  // Volvió a anotarla: lo entregado antes como tardío se dice una vez (un aviso que se cierra solo, nunca una franja;
  // de 'entregando' pasa directo a 'anota' sin la pantalla de «ahora la anota…») y ya no se anuncia la próxima vez.
  const tardiosAlVolver = conAnotador && estado === 'anota' && entregoTardios(codigo)
  useEffect(() => {
    if (!tardiosAlVolver) return
    addToast({ type: 'info', title: AVISO_TARDIOS_AL_VOLVER, duration: 6000 })
    olvidarEntregaTardia(codigo)
  }, [codigo, tardiosAlVolver])

  const nombreSinPerfil = nombreDelAnotadorDelCelular({ jugadores: ronda?.ronda_libre_jugadores ?? [], equipos: [], userId: anotadorId })
  const faltaPerfil = estado !== 'anota' && !!anotadorId && nombreSinPerfil === NOMBRE_ANOTADOR_GENERICO && !(anotadorId in nombresDePerfil)
  useEffect(() => {
    if (!faltaPerfil || !anotadorId) return
    let vivo = true
    // Una falla deja el genérico («otra persona»): no frena la pantalla.
    void leerNombresDePerfilCon(createClient(), [anotadorId]).then(
      m => { if (vivo) setNombresDePerfil(p => ({ ...p, [anotadorId]: m.get(anotadorId) ?? '' })) },
      () => { if (vivo) setNombresDePerfil(p => ({ ...p, [anotadorId]: '' })) },
    )
    return () => { vivo = false }
  }, [faltaPerfil, anotadorId])

  const nombre = nombreDelAnotadorDelCelular({
    jugadores: ronda?.ronda_libre_jugadores ?? [], equipos: [], userId: anotadorId,
    nombreDePerfil: anotadorId ? nombresDePerfil[anotadorId] || null : null,
  })

  return {
    estado,
    nombre: nombre === NOMBRE_ANOTADOR_GENERICO ? NOMBRE_OTRO_ANOTADOR : nombre,
    entrego: estado !== 'anota' && entregoTardios(codigo),
    apartados: estado !== 'anota' && Object.keys(leerRechazados(codigo)).length > 0,
    turno: conAnotador ? (tarjeta?.anotador_turno ?? 0) : null,
    selloTardios: conAnotador ? (vigente?.tardios_usados_at ?? null) : null,
    releer,
  }
}
