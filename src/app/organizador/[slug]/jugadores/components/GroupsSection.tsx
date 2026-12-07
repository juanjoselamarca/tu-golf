'use client'

import { useState } from 'react'
import { AlertTriangle } from '@/components/icons'
import type { CandidatosDelGrupo, CandidatosDeUnEquipo } from '../hooks/candidatosPorEquipo'
import { inputStyle } from '../styles'
import type { TournamentGroup } from '../types'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import type { AnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import { TarjetaDelGrupo, type CopaDeLaTarjeta } from './TarjetaDelGrupo'
import { MAX_GRUPOS_POR_SALIDA, unidadDelGrupo } from '@/golf/torneo/salidas'

interface Props {
  tournamentStatus: string
  groups: TournamentGroup[]
  newGroupName: string
  setNewGroupName: (v: string) => void
  newGroupTeeTime: string
  setNewGroupTeeTime: (v: string) => void
  creatingGroup: boolean
  onCreateGroup: () => void
  teeStartTime: string
  setTeeStartTime: (v: string) => void
  teeInterval: number
  setTeeInterval: (v: number) => void
  generatingTees: boolean
  onGenerateTeeTimes: () => void
  /** Cuántos grupos comparten hora al generar (los que la comparten se anotan en una pantalla). */
  gruposPorSalida: number
  setGruposPorSalida: (v: number) => void
  /** La hora de un grupo, a mano («HH:MM»). false = no se guardó. */
  onSetTeeTime: (groupId: string, hhmm: string) => Promise<boolean>
  /** Quién anota cada grupo, antes de iniciar. null = ya no se elige acá (torneo iniciado). */
  anotador: AnotadorDeGrupos | null
  /** Inscritos aprobados (ids): el aviso de «falta elegir quién anota» cuenta los mismos grupos que el inicio. */
  aprobados?: ReadonlySet<string>
  /** Match play: cada grupo es un match (toda la sección dice «match»). */
  esMatchPlay: boolean
  onDeleteGroup: (groupId: string) => void
  /** Con los grupos fijos (`notaDeGruposFijos`), por qué: no se crean grupos ni se borra uno con tarjeta o
   *  jugadores (#810). `null` = todavía se rearman. */
  notaGruposFijos: string | null
  /** En formatos de equipo (scramble/best ball/foursome), el grupo ES el
   *  equipo: la sección se re-etiqueta y valida el tamaño esperado. */
  isTeam: boolean
  teamSize: number
  /** Máximo de jugadores por grupo (`maxJugadoresDelGrupo`); null = sin tope. */
  capacidadDelGrupo?: number | null
  /** Copa por equipos: cada tarjeta muestra el equipo de cada jugador. null = no es copa. */
  copa?: CopaDeLaTarjeta | null
  /** Scramble/foursome: el hándicap de cada pareja (calculado y del comité). null = el formato no tiene uno. */
  handicapDeParejas: {
    parejas: ReadonlyMap<string, HandicapDePareja>
    guardar: GuardarHandicap
    editable: boolean
    /** La lectura falló: se avisa y no se edita (sin saber el número vigente, la escritura no tiene `esperado`). */
    errorLectura: boolean
    reintentando: boolean
    releer: () => void
  } | null
  /** Llenar cada grupo desde su propia card: los aprobados sin grupo y cómo moverlos. null = ya no se rearman. */
  asignacion?: {
    sinGrupo: CandidatosDeUnEquipo[]
    /** Lo que ofrece la card de un grupo (en una copa, solo el equipo que le falta, y cuántos no tienen equipo). Sin dato, `sinGrupo`. */
    delGrupo?: (g: TournamentGroup) => CandidatosDelGrupo
    /** groupId '' = sacarlo del grupo. */
    onAsignar: (playerId: string, groupId: string) => Promise<void>
  } | null
}

/** Sección de grupos de salida: crear grupo, generar horarios, cards de grupo.
 *  Extraído verbatim de JugadoresPanel. */
export function GroupsSection({
  tournamentStatus, groups,
  newGroupName, setNewGroupName, newGroupTeeTime, setNewGroupTeeTime,
  creatingGroup, onCreateGroup,
  teeStartTime, setTeeStartTime, teeInterval, setTeeInterval,
  generatingTees, onGenerateTeeTimes, gruposPorSalida, setGruposPorSalida, onSetTeeTime, anotador, aprobados, esMatchPlay,
  onDeleteGroup, notaGruposFijos,
  isTeam, teamSize, capacidadDelGrupo = null, copa = null, handicapDeParejas, asignacion = null,
}: Props) {
  // Un movimiento a la vez: el doble toque con guante no manda dos asignaciones cruzadas.
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const mover = async (playerId: string, groupId: string) => {
    if (!asignacion || moviendo) return
    setMoviendo(playerId)
    try { await asignacion.onAsignar(playerId, groupId) } finally { setMoviendo(null) }
  }
  const quedanSinGrupo = asignacion?.sinGrupo.reduce((n, e) => n + e.jugadores.length, 0) ?? 0
  // Lleno (`capacidadDelGrupo`, el mismo tope que el inicio), la card ya no ofrece a nadie: si no, el error salía
  // recién al iniciar. Cuenta como el inicio: solo los aprobados (un pendiente en el match no lo llena).
  const hayAprobados = !aprobados || aprobados.size > 0
  // Una sola palabra para la sección entera: en match play cada grupo es un match; en equipos, un equipo.
  const { uno: noun, varios: nouns } = unidadDelGrupo(esMatchPlay, isTeam)
  const Nouns = nouns[0].toUpperCase() + nouns.slice(1)
  // Anotador: todo o nada (`motivoAnotadores`). Con algunos elegidos y otros no, se dice acá cuántos faltan.
  // Cuenta como el inicio: solo los grupos con algún inscrito aprobado.
  const conJugadores = groups.filter((g) => g.players.some((p) => !aprobados || aprobados.has(p.player_id)))
  const sinAnotador = conJugadores.filter((g) => !g.anotador_user_id).length
  const faltaAnotador = anotador != null && sinAnotador > 0 && sinAnotador < conJugadores.length
  // Con el torneo en juego la hora decide qué tarjetas se anotan juntas: se muestra, no se cambia.
  const horaEditable = tournamentStatus !== 'closed' && !notaGruposFijos
  const rotuloPorSalida = `${Nouns} por salida`
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: '16px',
        boxShadow: 'var(--shadow-card)',
        padding: '28px',
        marginBottom: '32px',
      }}
    >
      <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '20px', color: 'var(--text)', margin: isTeam ? '0 0 6px' : '0 0 20px' }}>
        {esMatchPlay ? `Matches (${groups.length})` : isTeam ? `Equipos (${groups.length})` : `Grupos de salida (${groups.length})`}
      </h2>
      {isTeam && (
        <div style={{ fontSize: '13px', color: 'var(--text-2)', margin: '0 0 20px' }}>
          Cada grupo es un equipo de {teamSize} jugador{teamSize !== 1 ? 'es' : ''}.
        </div>
      )}

      {/* Crear grupo: mientras los grupos se puedan rearmar (antes del inicio). Con los grupos fijos nadie
       *  podría poblar uno nuevo: en su lugar, la nota de por qué (#810). */}
      {notaGruposFijos && tournamentStatus !== 'closed' && (
        <p style={{ fontSize: '13px', color: 'var(--text-2)', margin: '0 0 20px' }}>{notaGruposFijos}</p>
      )}
      {tournamentStatus !== 'closed' && !notaGruposFijos && (
        // Un form: Enter en el nombre crea (con guante no hay que ir a buscar el botón).
        <form
          onSubmit={(e) => { e.preventDefault(); if (!creatingGroup && newGroupName.trim()) onCreateGroup() }}
          style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '20px' }}
        >
          <div style={{ flex: '1 1 180px' }}>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }}>Nombre del {noun}</label>
            <input
              type="text"
              placeholder={esMatchPlay ? 'Ej: Match 1' : isTeam ? 'Ej: Equipo 1' : 'Ej: Grupo 1'}
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              style={{ ...inputStyle, width: '100%' }}
            />
          </div>
          <div style={{ flex: '0 1 160px' }}>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }}>Hora de salida (opc.)</label>
            <input
              type="time"
              value={newGroupTeeTime}
              onChange={(e) => setNewGroupTeeTime(e.target.value)}
              style={{ ...inputStyle, width: '100%' }}
            />
          </div>
          <button
            type="submit"
            disabled={creatingGroup || !newGroupName.trim()}
            style={{
              background: 'var(--brand)',
              color: 'var(--brand-dark)',
              fontWeight: 600,
              fontSize: '14px',
              padding: '10px 20px',
              minHeight: '44px',
              borderRadius: '8px',
              border: 'none',
              cursor: creatingGroup || !newGroupName.trim() ? 'not-allowed' : 'pointer',
              opacity: creatingGroup || !newGroupName.trim() ? 0.6 : 1,
              whiteSpace: 'nowrap',
            }}
          >
            {creatingGroup ? '...' : `Crear ${noun}`}
          </button>
        </form>
      )}

      {/* Generate tee times */}
      {horaEditable && groups.length > 0 && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '20px', padding: '16px', background: 'var(--bg)', borderRadius: '10px', border: '1px solid var(--border)' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }}>Hora inicio</label>
            <input
              type="time"
              value={teeStartTime}
              onChange={(e) => setTeeStartTime(e.target.value)}
              style={{ ...inputStyle, width: '120px' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }}>Intervalo (min)</label>
            <input
              type="number"
              value={teeInterval}
              onChange={(e) => setTeeInterval(Math.max(1, parseInt(e.target.value) || 10))}
              min={1}
              max={30}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div>
            <label htmlFor="grupos-por-salida" style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }}>{rotuloPorSalida}</label>
            <input
              id="grupos-por-salida"
              type="number"
              value={gruposPorSalida}
              onChange={(e) => setGruposPorSalida(Math.min(MAX_GRUPOS_POR_SALIDA, Math.max(1, parseInt(e.target.value) || 1)))}
              min={1}
              max={MAX_GRUPOS_POR_SALIDA}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <button
            type="button"
            onClick={onGenerateTeeTimes}
            disabled={generatingTees}
            style={{
              // Sin relleno dorado: el oro como texto (--brand-on-bg) da 4,84:1 sobre --bg y 4,26 sobre su tinte.
              background: 'transparent',
              border: '1px solid var(--border-md)',
              color: 'var(--brand-on-bg)',
              fontWeight: 600,
              fontSize: '13px',
              padding: '10px 16px',
              minHeight: '44px',
              borderRadius: '8px',
              cursor: generatingTees ? 'not-allowed' : 'pointer',
              opacity: generatingTees ? 0.6 : 1,
              whiteSpace: 'nowrap',
            }}
          >
            {generatingTees ? 'Generando...' : `Generar horarios (${groups.length} ${groups.length !== 1 ? nouns : noun})`}
          </button>
        </div>
      )}

      {/* Aviso de anotadores fuera de la grilla (no como una celda más) y como advertencia: ícono + color. */}
      {faltaAnotador && (
        <p
          role="status"
          style={{
            display: 'flex', alignItems: 'flex-start', gap: '8px', margin: '0 0 12px', padding: '10px 12px',
            background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', borderRadius: '10px',
            fontSize: '13px', color: 'var(--text)',
          }}
        >
          <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--status-warn-fg)', marginTop: '1px' }} />
          <span>Falta elegir quién anota {sinAnotador} {sinAnotador !== 1 ? nouns : noun}. Para iniciar, todos con anotador o ninguno.</span>
        </p>
      )}

      {/* Group cards */}
      {groups.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-2)', fontSize: '13px' }}>
          {isTeam && !esMatchPlay ? `Sin equipos aún. Crea equipos de ${teamSize} y asigna jugadores.` : `Sin ${nouns} aún. Crea ${nouns} y asigna jugadores.`}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fill, minmax(min(250px, 100%), 1fr))' }}>
          {handicapDeParejas?.errorLectura && (
            <div
              role="alert"
              style={{
                gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                background: 'var(--error-bg)', border: '1px solid var(--error-border)', borderRadius: '10px', padding: '8px 12px',
                fontSize: '13px', color: 'var(--error-fg)',
              }}
            >
              No se pudo leer el hándicap de las parejas.
              <button
                type="button"
                onClick={handicapDeParejas.releer}
                disabled={handicapDeParejas.reintentando}
                style={{
                  opacity: handicapDeParejas.reintentando ? 0.6 : 1,
                  minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--error-border)',
                  background: 'transparent', color: 'var(--error-fg)', fontSize: '13px', fontWeight: 600,
                  cursor: handicapDeParejas.reintentando ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {handicapDeParejas.reintentando ? 'Reintentando…' : 'Reintentar'}
              </button>
            </div>
          )}
          {groups.map((g) => (
            <TarjetaDelGrupo
              key={g.id}
              g={g}
              noun={noun}
              isTeam={isTeam}
              teamSize={teamSize}
              capacidad={capacidadDelGrupo}
              copa={copa}
              aprobados={aprobados}
              hayAprobados={hayAprobados}
              tournamentStatus={tournamentStatus}
              notaGruposFijos={notaGruposFijos}
              horaEditable={horaEditable}
              onSetTeeTime={onSetTeeTime}
              onDeleteGroup={onDeleteGroup}
              anotador={anotador}
              handicapDeParejas={handicapDeParejas}
              asignacion={asignacion ? {
                ...(asignacion.delGrupo ? asignacion.delGrupo(g) : { candidatos: asignacion.sinGrupo, sinEquipo: 0 }),
                quedanSinGrupo,
                moviendo: moviendo != null,
                mover: (playerId, groupId) => void mover(playerId, groupId),
              } : null}
            />
          ))}
        </div>
      )}
    </div>
  )
}
