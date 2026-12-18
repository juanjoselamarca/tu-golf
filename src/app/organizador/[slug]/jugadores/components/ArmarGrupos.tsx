'use client'

// «Armar grupos» en un toque, desde Inscritos: apenas entra la lista, el paso que sigue está ahí mismo.

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle, Shuffle } from '@/components/icons'
import { ChipsRadio } from '@/components/ui/ChipsRadio'
import { useTapGuard } from '@/hooks/useTapGuard'
import { isMatchPlayFormat, isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { listaCorta, maxJugadoresDelGrupo, tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { esScrambleDeParejas, JUGADORES_DEL_TRIO } from '@/golf/torneo/trio-de-parejas'
import { gruposPorSalidaPorDefecto, INTERVALO_DE_SALIDA_POR_DEFECTO, primeraSalidaDelTorneo, unidadDelGrupo } from '@/golf/torneo/salidas'
import { inscritoAprobado } from '@/golf/tournament-status'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { tamanosDeLosGrupos, type OrdenDelArmado } from '../hooks/armadoDeGrupos'
import { aprobadosEnElGrupo } from '../hooks/candidatosPorEquipo'
import { trioConAsignacionOficial } from '../hooks/terceroEnLaPareja'
import { useContextoDelPanel } from '../hooks/contextoDelPanel'
import { usePestanaDelPanel } from '../hooks/usePestanaDelPanel'
import { useArmadoRapido, type ArmadoHecho } from '../hooks/useArmadoRapido'
import type { Category, Player, Tournament, TournamentGroup } from '../types'
import { inputStyle } from '../styles'
import { ArmadoRapido } from './ArmadoRapido'
import { TrioDeParejas } from './TrioDeParejas'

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

const botonDeTexto = {
  minHeight: 44, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', flexShrink: 0,
  color: 'var(--brand-on-bg)', fontSize: 15, fontWeight: 600,
} as const

function Armado({ players, groups, categories, tournament, avisar }: Props & { tournament: Tournament; avisar: () => void }) {
  const formato = resolveFormatoJuego(tournament)
  const esMatchPlay = isMatchPlayFormat(formato)
  const equipos = isTeamFormat(tournament.format)
  const lados = esMatchPlay ? ladosDeLaCopa(categories) : null
  const tamanoDelEquipo = equipos ? maxJugadoresDelGrupo(formato, tournament.team_config?.size ?? null) ?? tournament.team_config?.size ?? 2 : null
  const unidad = unidadDelGrupo(esMatchPlay, equipos, tamanoDelEquipo)

  const [orden, setOrden] = useState<OrdenDelArmado>('lista')
  const [deA, setDeA] = useState<number>(TAMANOS_DE_SALIDA[0])
  const [cambiando, setCambiando] = useState(false)
  const [hecho, setHecho] = useState<ArmadoHecho | null>(null)
  // La primera salida que el organizador eligió al crear el torneo; sin elegir (o sin la columna), la de siempre.
  const primeraSalida = primeraSalidaDelTorneo(tournament.first_tee_time)
  const [inicio, setInicio] = useState(primeraSalida)
  const { irA } = usePestanaDelPanel(tournament.status)
  // El estado `ocupado` se lee igual en dos toques del mismo cuadro: cada jugador quedaría en dos grupos.
  const tapGuard = useTapGuard()
  // Al armar, el botón tocado desaparece: el foco pasa a lo que sigue.
  const verGrupos = useRef<HTMLButtonElement>(null)
  const botonArmar = useRef<HTMLButtonElement>(null)
  // Al deshacer, «Armar» vuelve recién cuando se releen los grupos: el foco lo espera.
  const enfocarArmar = useRef(false)
  useEffect(() => { if (hecho) verGrupos.current?.focus({ preventScroll: true }) }, [hecho])
  useEffect(() => {
    if (!enfocarArmar.current || !botonArmar.current) return
    enfocarArmar.current = false
    botonArmar.current.focus({ preventScroll: true })
  }, [hecho, groups])
  const { armarMatches, armarGrupos, deshacerArmado, sumarAlTrio, ocupado } = useArmadoRapido({
    tournament, players, lados, gruposFijos: false, fetchGroups: async () => avisar(),
    horario: { inicio, intervalo: INTERVALO_DE_SALIDA_POR_DEFECTO, porSalida: gruposPorSalidaPorDefecto(formato, tamanoDelEquipo ?? 2) },
  })

  const enGrupo = new Set(groups.flatMap((g) => g.players.map((gp) => gp.player_id)))
  const libres = players.filter((p) => inscritoAprobado(p.status) && !enGrupo.has(p.id))

  if (esMatchPlay) {
    // Copa: recién con los dos equipos inscritos hay a quién cruzar (pegada la mitad, cada uno quedaría sin rival).
    const delLado = (l: 'A' | 'B') => libres.filter((p) => ladoDeLaCategoria(p.category_id, lados) === l).length
    const [a, b] = [delLado('A'), delLado('B')]
    if (!lados || a === 0 || b === 0) return null
    return <ArmadoRapido copa={{ libres: a + b, sinEquipo: libres.length - a - b, onArmar: () => void tapGuard(() => armarMatches()) }} parejas={null} ocupado={ocupado} />
  }

  const tamano = tamanoDelEquipo ?? deA
  const cuantos = equipos ? Math.floor(libres.length / tamano) : tamanosDeLosGrupos(libres.length, tamano).length
  // Con equipos, los que no alcanzan a completar uno se dicen por su nombre: si no, el que sobra se descubre en el tee.
  const sueltos = equipos && cuantos === 0 && groups.some((g) => g.players.length > 0) ? libres : []
  const haySalidas = groups.some((g) => g.tee_time)
  // Scramble de parejas con número impar: el que sobra puede sumarse a un equipo de 3 (trio-de-parejas.ts, pantalla 12).
  const idsAprobados = new Set(players.filter((p) => inscritoAprobado(p.status)).map((p) => p.id))
  const aprobados = idsAprobados.size
  const sinTrio = !groups.some((g) => aprobadosEnElGrupo(g, (id) => idsAprobados.has(id)) >= JUGADORES_DEL_TRIO)
  const trio = esScrambleDeParejas(formato, tamanoDeEquipoConfigurado(tournament.team_config)) && sueltos.length === 1 && aprobados % 2 === 1 && sinTrio
    ? sueltos[0]
    : null
  const plural = (n: number) => `${n} ${n === 1 ? unidad.uno : unidad.varios}`
  // Uno que llega tarde no abre un grupo: entra al que tiene espacio (`planDeGrupos`).
  const entraAUno = !equipos && libres.length === 1 && groups.some((g) => g.players.length > 0 && g.players.length < tamano)
  const armadas = unidad.uno === 'pareja' ? ['armada', 'armadas'] : ['armado', 'armados']
  const { enFrase } = presentacionHandicapInscrito(tournament.hcp_calc_mode)
  const porNumero = `Por ${enFrase}`
  const ordenes = [{ valor: 'lista', texto: 'Orden de lista' }, { valor: 'indice', texto: porNumero }] as const

  const textoDeLoHecho = (h: ArmadoHecho) => {
    const listos = `${plural(h.grupos)} ${h.grupos === 1 ? armadas[0] : armadas[1]}`
    if (h.incompleto) return `${listos}. Falta alguna hora o quién anota.`
    return h.creados.length === 0 ? 'Listo, quedaron en los grupos que tenías.' : `${listos}, con hora de salida.`
  }
  const armar = () => tapGuard(async () => {
    const h = await armarGrupos({ tamano, orden, unidad, equipos })
    if (h) { setHecho(h); setCambiando(false) }
  })
  const deshacer = () => tapGuard(async () => { if (hecho && await deshacerArmado(hecho)) { enfocarArmar.current = true; setHecho(null) } })
  const vacio = !hecho && cuantos === 0 && sueltos.length === 0

  return (
    <div style={vacio ? undefined : { margin: '0 0 16px', display: 'grid', gap: 8 }}>
      {/* Siempre montado: un lector de pantalla solo anuncia el cambio de una región que ya existía. */}
      <div role="status" style={{ fontSize: 15, color: 'var(--text)' }}>
        {hecho && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {hecho.incompleto
              ? <AlertTriangle size={20} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--status-warn-fg)' }} />
              : <CheckCircle size={20} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--status-live-fg)' }} />}
            {textoDeLoHecho(hecho)}
          </span>
        )}
      </div>
      {hecho && (
        <div style={{ display: 'flex', gap: 24, paddingLeft: 26 }}>
          <button ref={verGrupos} type="button" style={botonDeTexto} onClick={() => irA('grupos')}>Ver grupos</button>
          <button type="button" disabled={ocupado != null} style={botonDeTexto} onClick={() => void deshacer()}>Deshacer</button>
        </div>
      )}
      {trio && (
        <TrioDeParejas
          aprobados={aprobados}
          nombre={nombreDelInscrito(trio)}
          conOficial={trioConAsignacionOficial(tournament.team_config)}
          ocupado={ocupado != null}
          onSumar={() => void tapGuard(async () => { await sumarAlTrio(trio.id) })}
        />
      )}
      {sueltos.length > 0 && !trio && (
        <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--status-warn-fg)' }}>
          <AlertTriangle size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
          Sin {unidad.uno}: {listaCorta(sueltos.map((p) => nombreDelInscrito(p)))}
        </p>
      )}
      {cuantos > 0 && (
        <>
          <button
            ref={botonArmar}
            type="button"
            disabled={ocupado != null}
            aria-busy={ocupado === 'armar'}
            onClick={() => void armar()}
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
              {equipos ? '' : `De a ${tamano} · `}{orden === 'lista' ? 'Orden de lista' : porNumero} · {haySalidas ? 'Después de la última salida' : `Desde las ${inicio}`}
            </span>
            <button type="button" aria-expanded={cambiando} onClick={() => setCambiando((v) => !v)} style={botonDeTexto}>{cambiando ? 'Listo' : 'Cambiar'}</button>
          </div>
          {cambiando && (
            <div style={{ display: 'grid', gap: 8 }}>
              {!equipos && <ChipsRadio etiqueta="Jugadores por grupo" opciones={TAMANOS_DE_SALIDA.map((n) => ({ valor: String(n), texto: `De a ${n}` }))} valor={String(deA)} onElegir={(v) => setDeA(Number(v))} />}
              <ChipsRadio etiqueta="Orden" opciones={ordenes} valor={orden} onElegir={(v) => setOrden(v as OrdenDelArmado)} />
              {!haySalidas && (
                <label style={{ display: 'grid', gap: 8, fontSize: 13, color: 'var(--text-2)', justifyItems: 'start' }}>
                  Primera salida
                  <input type="time" value={inicio} onChange={(e) => setInicio(e.target.value || primeraSalida)} style={{ ...inputStyle, minHeight: 44, fontSize: 16, width: 140 }} />
                </label>
              )}
              {equipos && orden === 'indice' && <p style={{ margin: 0, fontSize: 14, color: 'var(--text-2)' }}>Quedan equilibrados: los más bajos con los más altos.</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}
