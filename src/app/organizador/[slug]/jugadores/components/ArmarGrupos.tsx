'use client'

// «Armar grupos» en un toque, desde Inscritos: apenas entra la lista, el paso que sigue está ahí mismo.

import { useState } from 'react'
import { CheckCircle, Shuffle } from '@/components/icons'
import { isMatchPlayFormat, isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { maxJugadoresDelGrupo } from '@/golf/torneo/gestion-en-juego'
import { gruposPorSalidaPorDefecto, HORA_DE_INICIO_POR_DEFECTO, INTERVALO_DE_SALIDA_POR_DEFECTO, unidadDelGrupo } from '@/golf/torneo/salidas'
import { inscritoAprobado } from '@/golf/tournament-status'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { tamanosDeLosGrupos, type OrdenDelArmado } from '../hooks/armadoDeGrupos'
import { useContextoDelPanel } from '../hooks/contextoDelPanel'
import { useArmadoRapido, type ArmadoHecho } from '../hooks/useArmadoRapido'
import type { Category, Player, Tournament, TournamentGroup } from '../types'
import { ArmadoRapido } from './ArmadoRapido'

/** De a cuántos sale un grupo en un individual: el fourball, o de a tres si el comité lo prefiere. */
const TAMANOS_DE_SALIDA = [4, 3] as const

interface Props {
  players: Player[]
  groups: TournamentGroup[]
  categories: Category[]
  /** El torneo no empieza y los grupos todavía se rearman. */
  editable: boolean
}

export function ArmarGrupos(props: Props) {
  const panel = useContextoDelPanel()
  // Sin los grupos leídos no se sabe quién falta: ofrecer armarlos sería un «24 sin grupo» falso.
  if (!panel || !panel.gruposLeidos || !props.editable) return null
  return <Armado {...props} tournament={panel.tournament} avisar={panel.avisarCambioDeGrupos} />
}

function Opciones<T extends string | number>({ rotulo, opciones, elegida, onElegir }: {
  rotulo: string; opciones: ReadonlyArray<{ valor: T; texto: string }>; elegida: T; onElegir: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={rotulo} style={{ display: 'flex', gap: 8 }}>
      {opciones.map((o) => (
        <button
          key={o.valor} type="button" role="radio" aria-checked={o.valor === elegida} onClick={() => onElegir(o.valor)}
          style={{
            flex: '1 1 0', minHeight: 44, borderRadius: 10, fontSize: 15, cursor: 'pointer', color: 'var(--text)',
            fontWeight: o.valor === elegida ? 700 : 500, background: o.valor === elegida ? 'var(--gold-soft)' : 'var(--bg-surface)',
            border: o.valor === elegida ? '2px solid var(--brand)' : '1px solid var(--border-md)',
          }}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

const botonDeTexto = {
  minHeight: 44, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', flexShrink: 0,
  color: 'var(--brand-on-bg)', fontSize: 15, fontWeight: 600,
} as const

function Armado({ players, groups, categories, tournament, avisar }: Props & { tournament: Tournament; avisar: () => void }) {
  const formato = resolveFormatoJuego(tournament)
  const esMatchPlay = isMatchPlayFormat(formato)
  const equipos = isTeamFormat(tournament.format)
  const lados = esMatchPlay ? ladosDeLaCopa(categories) : null
  const tamanoDelEquipo = equipos ? maxJugadoresDelGrupo(formato, tournament.team_config?.size ?? null) : null
  const unidad = unidadDelGrupo(esMatchPlay, equipos, tamanoDelEquipo)

  const [orden, setOrden] = useState<OrdenDelArmado>('lista')
  const [deA, setDeA] = useState<number>(TAMANOS_DE_SALIDA[0])
  const [cambiando, setCambiando] = useState(false)
  const [hecho, setHecho] = useState<ArmadoHecho | null>(null)
  const { armarMatches, armarGrupos, deshacerArmado, ocupado } = useArmadoRapido({
    tournament, players, lados, gruposFijos: false, fetchGroups: async () => avisar(),
    horario: { inicio: HORA_DE_INICIO_POR_DEFECTO, intervalo: INTERVALO_DE_SALIDA_POR_DEFECTO, porSalida: gruposPorSalidaPorDefecto(formato, tamanoDelEquipo ?? 2) },
  })

  const enGrupo = new Set(groups.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const libres = players.filter((p) => inscritoAprobado(p.status) && !enGrupo.has(p.id))

  if (esMatchPlay) {
    // Copa: recién con los dos equipos inscritos hay a quién cruzar (pegada la mitad, cada uno quedaría sin rival).
    const delLado = (l: 'A' | 'B') => libres.filter((p) => ladoDeLaCategoria(p.category_id, lados) === l).length
    const [a, b] = [delLado('A'), delLado('B')]
    if (!lados || a === 0 || b === 0) return null
    return <ArmadoRapido copa={{ libres: a + b, sinEquipo: libres.length - a - b, onArmar: () => void armarMatches() }} parejas={null} ocupado={ocupado} />
  }

  const tamano = tamanoDelEquipo ?? deA
  const cuantos = equipos ? Math.floor(libres.length / tamano) : tamanosDeLosGrupos(libres.length, tamano).length
  if (cuantos === 0 && !hecho) return null
  const plural = (n: number) => `${n} ${n === 1 ? unidad.uno : unidad.varios}`
  // Uno que llega tarde no abre un grupo: entra al que tiene espacio (`planDeGrupos`).
  const entraAUno = !equipos && libres.length === 1 && groups.some((g) => g.players.length > 0 && g.players.length < tamano)
  const armadas = unidad.uno === 'pareja' ? ['armada', 'armadas'] : ['armado', 'armados']
  const porNumero = `Por ${presentacionHandicapInscrito(tournament.hcp_calc_mode).enFrase}`
  const ordenes = [{ valor: 'lista', texto: 'Orden de lista' }, { valor: 'indice', texto: porNumero }] as const

  return (
    <div style={{ margin: '0 0 16px', display: 'grid', gap: 8 }}>
      {hecho && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--text)' }}>
          <CheckCircle size={20} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--status-live-fg)' }} />
          <span style={{ flex: 1 }}>
            {hecho.creados.length === 0 ? 'Listo, quedaron en los grupos que tenías.' : `${plural(hecho.grupos)} ${hecho.grupos === 1 ? armadas[0] : armadas[1]}, con hora de salida.`}
          </span>
          <button type="button" disabled={ocupado != null} style={botonDeTexto} onClick={() => void deshacerArmado(hecho).then((ok) => { if (ok) setHecho(null) })}>
            Deshacer
          </button>
        </div>
      )}
      {cuantos > 0 && (
        <>
          <button
            type="button"
            disabled={ocupado != null}
            aria-busy={ocupado === 'armar'}
            onClick={() => void armarGrupos({ tamano, orden, unidad, equipos }).then((h) => { if (h) { setHecho(h); setCambiando(false) } })}
            style={{
              width: '100%', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              borderRadius: 12, border: 'none', background: 'var(--brand)', color: 'var(--brand-dark)', fontSize: 16, fontWeight: 600,
              cursor: ocupado ? 'wait' : 'pointer', opacity: ocupado ? 0.6 : 1, touchAction: 'manipulation',
            }}
          >
            <Shuffle size={20} aria-hidden="true" />
            {ocupado === 'armar' ? 'Armando…' : entraAUno ? `Poner a ${nombreDelInscrito(libres[0])} en un grupo` : `Armar ${plural(cuantos)}`}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 14, color: 'var(--text-2)' }}>
            <span>
              {equipos ? '' : `De a ${tamano} · `}{orden === 'lista' ? 'Orden de lista' : porNumero} · Desde las {HORA_DE_INICIO_POR_DEFECTO}
            </span>
            <button type="button" aria-expanded={cambiando} onClick={() => setCambiando((v) => !v)} style={botonDeTexto}>{cambiando ? 'Listo' : 'Cambiar'}</button>
          </div>
          {cambiando && (
            <div style={{ display: 'grid', gap: 8 }}>
              {!equipos && <Opciones rotulo="Jugadores por grupo" opciones={TAMANOS_DE_SALIDA.map((n) => ({ valor: n, texto: `De a ${n}` }))} elegida={deA as 3 | 4} onElegir={setDeA} />}
              <Opciones rotulo="Orden" opciones={ordenes} elegida={orden} onElegir={setOrden} />
              {equipos && orden === 'indice' && <p style={{ margin: 0, fontSize: 14, color: 'var(--text-2)' }}>Quedan equilibrados: los más bajos con los más altos.</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}
