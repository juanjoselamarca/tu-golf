'use client'

import { Trash2, X } from '@/components/icons'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import type { CandidatosDeUnEquipo } from '../hooks/candidatosPorEquipo'
import { grupoConJuego } from '../hooks/useGroups'
import type { AnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import { inputStyle } from '../styles'
import type { TournamentGroup } from '../types'
import { AnotadorDelGrupoCampo } from './AnotadorDelGrupoCampo'
import { HandicapDeParejaCampo } from './HandicapDeParejaCampo'
import { HoraDelGrupoCampo } from './HoraDelGrupoCampo'

/** Lo que la tarjeta necesita del hándicap de parejas de la sección. */
export interface HandicapDeParejasDeLaTarjeta {
  parejas: ReadonlyMap<string, HandicapDePareja>
  guardar: GuardarHandicap
  editable: boolean
  errorLectura: boolean
}

/** Llenar el grupo desde su tarjeta. */
export interface AsignacionDeLaTarjeta {
  /** Lo que ofrece el «Agregar jugador» de ESTE grupo (`candidatosPorEquipo`; en una copa, solo el otro equipo). */
  candidatos: CandidatosDeUnEquipo[]
  /** Aprobados sin grupo en todo el torneo: con 0, se dice que ya están todos. */
  quedanSinGrupo: number
  /** Hay un movimiento en vuelo en la sección: todas las tarjetas esperan (un toque doble no cruza dos). */
  moviendo: boolean
  /** groupId '' = sacarlo del grupo. */
  mover: (playerId: string, groupId: string) => void
}

interface Props {
  g: TournamentGroup
  /** «match», «equipo» o «grupo». */
  noun: string
  isTeam: boolean
  teamSize: number
  /** Máximo de jugadores del grupo (`maxJugadoresDelGrupo`); null = sin tope. */
  capacidad: number | null
  /** Inscritos aprobados (ids). Cuentan como el inicio: un pendiente no ocupa cupo y se marca. Sin dato, todos. */
  aprobados?: ReadonlySet<string>
  /** ¿Hay algún aprobado en el torneo? Sin ninguno, se manda a inscribir. */
  hayAprobados: boolean
  tournamentStatus: string
  notaGruposFijos: string | null
  horaEditable: boolean
  onSetTeeTime: (groupId: string, hhmm: string) => Promise<boolean>
  onDeleteGroup: (groupId: string) => void
  anotador: AnotadorDeGrupos | null
  handicapDeParejas: HandicapDeParejasDeLaTarjeta | null
  /** null = el grupo ya no se rearma (torneo iniciado o grupos fijos). */
  asignacion: AsignacionDeLaTarjeta | null
}

/** La tarjeta de un grupo (match o equipo) en el paso Grupos: cabecera, jugadores, agregar, anotador y hándicap. */
export function TarjetaDelGrupo({
  g, noun, isTeam, teamSize, capacidad, aprobados, hayAprobados, tournamentStatus, notaGruposFijos, horaEditable,
  onSetTeeTime, onDeleteGroup, anotador, handicapDeParejas, asignacion,
}: Props) {
  const aprobado = (playerId: string) => !aprobados || aprobados.has(playerId)
  // Como el inicio: solo cuentan los aprobados (un pendiente en el grupo no juega ni ocupa el cupo).
  const enElGrupo = g.players.filter((gp) => aprobado(gp.player_id)).length
  const lleno = capacidad != null && enElGrupo >= capacidad
  const completo = enElGrupo === teamSize
  const moviendo = asignacion?.moviendo ?? false
  const candidatos = asignacion?.candidatos ?? []
  const hayCandidatos = candidatos.some((e) => e.jugadores.length > 0)
  const borrable = tournamentStatus !== 'closed' && !(notaGruposFijos && grupoConJuego(g))

  return (
    <div style={{ background: 'var(--bg)', border: '1px solid var(--border-md)', borderRadius: '10px', padding: '16px', minWidth: 0 }}>
      {/* LB-30: el nombre en su propia línea (uno largo, «P1 Fernández-Valdivieso + Tomás», ya no comparte fila con
       *  la hora y el basurero, que lo partían en 3-4 líneas a 390/360); debajo, la hora y el basurero. */}
      <h3 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>
        {g.name}
      </h3>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        {isTeam && (
          <span
            title={completo ? 'Equipo completo' : `Debería tener ${teamSize} jugadores`}
            style={{
              fontSize: '13px', fontWeight: 700, padding: '1px 7px', borderRadius: '10px',
              // Sin relleno dorado: el oro como texto (--brand-on-bg) cumple AA sobre --bg, no sobre su tinte (4,26:1).
              background: completo ? 'var(--status-live-bg)' : 'transparent',
              color: completo ? 'var(--status-live-fg)' : 'var(--brand-on-bg)',
              border: `1px solid ${completo ? 'rgba(34,197,94,0.3)' : 'var(--border-md)'}`,
            }}
          >
            {enElGrupo}/{teamSize}
          </span>
        )}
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
          <span style={{ fontSize: '13px', color: 'var(--brand-on-bg)', fontFamily: 'monospace' }}>
            {g.tee_time.includes('T') ? horaDeSalidaEnChile(g.tee_time) : g.tee_time}
          </span>
        )}
        {borrable && (
          <button
            type="button"
            aria-label={`Eliminar ${noun} ${g.name}`}
            disabled={moviendo}
            onClick={() => {
              const playerCount = g.players.length
              const msg = playerCount > 0
                ? `¿Eliminar "${g.name}"? ${playerCount} jugador${playerCount !== 1 ? 'es' : ''} asignado${playerCount !== 1 ? 's' : ''} quedará${playerCount !== 1 ? 'n' : ''} sin ${noun}.`
                : `¿Eliminar "${g.name}"?`
              if (window.confirm(msg)) onDeleteGroup(g.id)
            }}
            style={{
              marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              background: 'var(--error-bg)', border: '1px solid var(--error-border)', color: 'var(--error-fg)',
              borderRadius: '8px', width: '44px', height: '44px', padding: 0,
              cursor: moviendo ? 'wait' : 'pointer', opacity: moviendo ? 0.5 : 1,
            }}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {g.players.length === 0 && !asignacion ? (
        <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>Sin jugadores</div>
      ) : (
        g.players.map((gp) => (
          <div key={gp.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '15px', color: 'var(--text)', minHeight: asignacion ? '44px' : undefined, padding: asignacion ? 0 : '4px 0', borderTop: '1px solid var(--border)' }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              {gp.playerName}
              {!aprobado(gp.player_id) && (
                // Pendiente de aprobación: está en el grupo pero no juega ni ocupa cupo hasta que se apruebe.
                <span style={{ marginLeft: '8px', fontSize: '13px', fontWeight: 600, color: 'var(--status-warn-fg)', whiteSpace: 'nowrap' }}>
                  Pendiente
                </span>
              )}
            </span>
            {asignacion && (
              <button
                type="button"
                aria-label={`Sacar a ${gp.playerName} de ${g.name}`}
                disabled={moviendo}
                onClick={() => asignacion.mover(gp.player_id, '')}
                style={{ flexShrink: 0, background: 'transparent', border: 'none', color: 'var(--text-2)', minWidth: '44px', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: moviendo ? 'wait' : 'pointer', opacity: moviendo ? 0.5 : 1 }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        ))
      )}
      {asignacion && !lleno && (
        hayCandidatos ? (
          <select
            // inputStyle apaga el outline: el foco con teclado se ve con el anillo dorado.
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-on-bg)]"
            aria-label={`Agregar jugador a ${g.name}`}
            value=""
            disabled={moviendo}
            aria-busy={moviendo}
            onChange={(e) => { if (e.target.value) asignacion.mover(e.target.value, g.id) }}
            style={{ ...inputStyle, outline: undefined, width: '100%', minHeight: '44px', marginTop: '8px', fontWeight: 600, color: 'var(--brand-on-bg)', cursor: 'pointer', opacity: moviendo ? 0.5 : 1 }}
          >
            <option value="">+ Agregar jugador</option>
            {candidatos.map((e) => e.equipo ? (
              <optgroup key={e.equipo} label={e.equipo}>
                {e.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}
              </optgroup>
            ) : e.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>))}
          </select>
        ) : asignacion.quedanSinGrupo > 0 ? (
          // Copa: quedan inscritos sin match, pero son del mismo equipo que el que ya está en este, o no tienen equipo.
          <div style={{ fontSize: '13px', color: 'var(--text-2)', marginTop: '8px' }}>
            {g.players.length > 0
              ? `No quedan jugadores del otro equipo sin ${noun}.`
              : `A los inscritos sin ${noun} les falta el equipo. Elígelo en la pestaña Inscritos.`}
          </div>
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
  )
}
