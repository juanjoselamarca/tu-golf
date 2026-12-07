'use client'

import { useState } from 'react'
import { Trash2, X } from '@/components/icons'
import type { CandidatosDeUnEquipo } from '../hooks/candidatosPorEquipo'
import { inputStyle } from '../styles'
import type { TournamentGroup } from '../types'
import { grupoConJuego } from '../hooks/useGroups'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { HandicapDeParejaCampo } from './HandicapDeParejaCampo'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import type { AnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import { AnotadorDelGrupoCampo } from './AnotadorDelGrupoCampo'
import { HoraDelGrupoCampo } from './HoraDelGrupoCampo'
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
  isTeam, teamSize, capacidadDelGrupo = null, handicapDeParejas, asignacion = null,
}: Props) {
  // Un movimiento a la vez: el doble toque con guante no manda dos asignaciones cruzadas.
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const mover = async (playerId: string, groupId: string) => {
    if (!asignacion || moviendo) return
    setMoviendo(playerId)
    try { await asignacion.onAsignar(playerId, groupId) } finally { setMoviendo(null) }
  }
  const quedanSinGrupo = asignacion?.sinGrupo.reduce((n, e) => n + e.jugadores.length, 0) ?? 0
  // Lleno (`capacidadDelGrupo`, el mismo tope que el inicio), ya no ofrece a nadie: si no, el error salía recién al
  // iniciar. Cuenta como el inicio: solo los aprobados (un pendiente en el match no lo llena).
  const enElGrupo = (g: TournamentGroup) => g.players.filter((p) => !aprobados || aprobados.has(p.player_id)).length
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
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '20px' }}>
          <div style={{ flex: '1 1 180px' }}>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>Nombre del {noun}</label>
            <input
              type="text"
              placeholder={esMatchPlay ? 'Ej: Match 1' : isTeam ? 'Ej: Equipo 1' : 'Ej: Grupo 1'}
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              style={{ ...inputStyle, width: '100%' }}
            />
          </div>
          <div style={{ flex: '0 1 160px' }}>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>Hora de salida (opc.)</label>
            <input
              type="time"
              value={newGroupTeeTime}
              onChange={(e) => setNewGroupTeeTime(e.target.value)}
              style={{ ...inputStyle, width: '100%' }}
            />
          </div>
          <button
            type="button"
            onClick={onCreateGroup}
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
        </div>
      )}

      {/* Generate tee times */}
      {horaEditable && groups.length > 0 && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '20px', padding: '16px', background: 'var(--bg)', borderRadius: '10px', border: '1px solid var(--border)' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>Hora inicio</label>
            <input
              type="time"
              value={teeStartTime}
              onChange={(e) => setTeeStartTime(e.target.value)}
              style={{ ...inputStyle, width: '120px' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>Intervalo (min)</label>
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
            <label htmlFor="grupos-por-salida" style={{ display: 'block', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }}>{rotuloPorSalida}</label>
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
              background: 'rgba(196,153,42,0.15)',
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

      {/* Group cards */}
      {groups.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-2)', fontSize: '13px' }}>
          {isTeam && !esMatchPlay ? `Sin equipos aún. Crea equipos de ${teamSize} y asigna jugadores.` : `Sin ${nouns} aún. Crea ${nouns} y asigna jugadores.`}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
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
          {faltaAnotador && (
            <p role="status" style={{ fontSize: '13px', color: 'var(--text)', margin: 0 }}>
              Falta elegir quién anota {sinAnotador} {sinAnotador !== 1 ? nouns : noun}. Para iniciar, todos con anotador o ninguno.
            </p>
          )}
          {groups.map((g) => (
            <div
              key={g.id}
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border-md)',
                borderRadius: '10px',
                padding: '16px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', fontWeight: 600, color: 'var(--text)' }}>
                  {g.name}
                  {isTeam && (
                    <span
                      title={g.players.length === teamSize ? 'Equipo completo' : `Debería tener ${teamSize} jugadores`}
                      style={{
                        fontSize: '12px', fontWeight: 700, padding: '1px 7px', borderRadius: '10px',
                        background: g.players.length === teamSize ? 'rgba(34,197,94,0.15)' : 'rgba(196,153,42,0.15)',
                        color: g.players.length === teamSize ? 'var(--status-live-fg)' : 'var(--brand-on-bg)',
                        border: `1px solid ${g.players.length === teamSize ? 'rgba(34,197,94,0.3)' : 'var(--border-md)'}`,
                      }}
                    >
                      {g.players.length}/{teamSize}
                    </span>
                  )}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {horaEditable ? (
                    <HoraDelGrupoCampo
                      // La clave trae la hora guardada: al releer los grupos el campo muestra lo que quedó en la base.
                      key={g.tee_time ?? 'sin-hora'}
                      grupoId={g.id}
                      nombre={g.name}
                      guardada={(g.tee_time?.includes('T') ? horaDeSalidaEnChile(g.tee_time) : g.tee_time) ?? ''}
                      onGuardar={onSetTeeTime}
                    />
                  ) : g.tee_time && (
                    <span style={{ fontSize: '12px', color: 'var(--brand-on-bg)', fontFamily: 'monospace' }}>
                      {g.tee_time.includes('T') ? horaDeSalidaEnChile(g.tee_time) : g.tee_time}
                    </span>
                  )}
                  {tournamentStatus !== 'closed' && !(notaGruposFijos && grupoConJuego(g)) && (
                    <button
                      aria-label={`Eliminar ${noun} ${g.name}`}
                      onClick={() => {
                        const playerCount = g.players.length
                        const msg = playerCount > 0
                          ? `¿Eliminar "${g.name}"? ${playerCount} jugador${playerCount !== 1 ? 'es' : ''} asignado${playerCount !== 1 ? 's' : ''} quedará${playerCount !== 1 ? 'n' : ''} sin ${noun}.`
                          : `¿Eliminar "${g.name}"?`
                        if (window.confirm(msg)) onDeleteGroup(g.id)
                      }}
                      style={{ background: 'transparent', border: '1px solid var(--border-md)', color: 'var(--text-2)', borderRadius: '8px', minWidth: '44px', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              {g.players.length === 0 && !asignacion ? (
                <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>Sin jugadores</div>
              ) : (
                g.players.map((gp) => (
                  <div key={gp.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '15px', color: 'var(--text)', minHeight: asignacion ? '44px' : undefined, padding: asignacion ? 0 : '4px 0', borderTop: '1px solid var(--border)' }}>
                    {gp.playerName}
                    {asignacion && (
                      <button
                        type="button"
                        aria-label={`Sacar a ${gp.playerName} de ${g.name}`}
                        disabled={moviendo != null}
                        onClick={() => void mover(gp.player_id, '')}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-2)', minWidth: '44px', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: moviendo ? 'wait' : 'pointer', opacity: moviendo ? 0.5 : 1 }}
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))
              )}
              {asignacion && (
                capacidadDelGrupo != null && enElGrupo(g) >= capacidadDelGrupo ? null : quedanSinGrupo > 0 ? (
                  <select
                    aria-label={`Agregar jugador a ${g.name}`}
                    value=""
                    disabled={moviendo != null}
                    aria-busy={moviendo != null}
                    onChange={(e) => { if (e.target.value) void mover(e.target.value, g.id) }}
                    style={{ ...inputStyle, width: '100%', minHeight: '44px', marginTop: '8px', fontWeight: 600, color: 'var(--brand-on-bg)', cursor: 'pointer', opacity: moviendo ? 0.5 : 1 }}
                  >
                    <option value="">+ Agregar jugador</option>
                    {asignacion.sinGrupo.map((e) => e.equipo ? (
                      <optgroup key={e.equipo} label={e.equipo}>
                        {e.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}
                      </optgroup>
                    ) : e.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>))}
                  </select>
                ) : g.players.length === 0 && (
                  <div style={{ fontSize: '13px', color: 'var(--text-2)', marginTop: '8px' }}>
                    {hayAprobados ? `Todos los inscritos ya tienen ${noun}.` : 'Aún no hay inscritos. Agrégalos en la pestaña Inscritos.'}
                  </div>
                )
              )}
              {anotador && g.players.length > 0 && (
                <AnotadorDelGrupoCampo
                  grupoId={g.id}
                  nombre={g.name}
                  anotadorUserId={g.anotador_user_id ?? null}
                  candidatos={anotador.candidatos.get(g.id) ?? []}
                  nombreDelElegido={g.anotador_user_id ? anotador.nombres.get(g.anotador_user_id) ?? null : null}
                  guardando={anotador.guardando === g.id}
                  enEspera={anotador.guardando != null && anotador.guardando !== g.id}
                  onElegir={anotador.elegir}
                />
              )}
              {handicapDeParejas && g.players.length > 0 && (
                <HandicapDeParejaCampo
                  grupoId={g.id}
                  nombre={g.name}
                  pareja={handicapDeParejas.parejas.get(g.id)}
                  editable={handicapDeParejas.editable && !handicapDeParejas.errorLectura && g.ronda_libre_id == null}
                  guardar={handicapDeParejas.guardar}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
