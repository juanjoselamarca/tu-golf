'use client'

import { useState } from 'react'
import { ConfirmModal } from '@/components/ConfirmModal'
import { X } from '@/components/icons'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { aprobadosEnElGrupo, grupoLleno, textoSinEquipo, type CandidatosDeUnEquipo } from '../hooks/candidatosPorEquipo'
import { grupoConJuego } from '../hooks/useGroups'
import type { AnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import { inputStyle } from '../styles'
import type { TournamentGroup } from '../types'
import { AnotadorDelGrupoCampo, AnotadorDeLaSalida } from './AnotadorDelGrupoCampo'
import { ChipDelEquipo } from './ChipDelEquipo'
import { HandicapDeParejaCampo } from './HandicapDeParejaCampo'
import { HoraDelGrupoCampo } from './HoraDelGrupoCampo'
import { NombreDelGrupoCampo } from './NombreDelGrupoCampo'

/** Lo que la tarjeta necesita del hándicap de parejas de la sección. */
export interface HandicapDeParejasDeLaTarjeta {
  parejas: ReadonlyMap<string, HandicapDePareja>
  guardar: GuardarHandicap
  editable: boolean
  errorLectura: boolean
}

/** Copa por equipos: el equipo de cada jugador, con el mismo chip que la fila de Inscritos. */
export interface CopaDeLaTarjeta {
  lados: Record<LadoDeCopa, LadoDeLaCopa>
  ladoDe: (playerId: string) => LadoDeCopa | null
}

/** Llenar el grupo desde su tarjeta. */
export interface AsignacionDeLaTarjeta {
  /** Lo que ofrece el «Agregar jugador» de ESTE grupo (`candidatosPorEquipo`; en una copa, solo el otro equipo). */
  candidatos: CandidatosDeUnEquipo[]
  /** Copa: aprobados sin grupo que no se ofrecen porque no tienen equipo (`candidatosDelGrupo`). */
  sinEquipo: number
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
  /** Copa por equipos; null = no es copa (sin chip de equipo). */
  copa?: CopaDeLaTarjeta | null
  /** Inscritos aprobados (ids). Cuentan como el inicio: un pendiente no ocupa cupo y se marca. Sin dato, todos. */
  aprobados?: ReadonlySet<string>
  /** ¿Hay algún aprobado en el torneo? Sin ninguno, se manda a inscribir. */
  hayAprobados: boolean
  tournamentStatus: string
  notaGruposFijos: string | null
  horaEditable: boolean
  onSetTeeTime: (groupId: string, hhmm: string) => Promise<boolean>
  /** Renombra el grupo; false = no se guardó. */
  onRenameGroup: (groupId: string, nombre: string) => Promise<boolean>
  onDeleteGroup: (groupId: string) => void
  anotador: AnotadorDeGrupos | null
  handicapDeParejas: HandicapDeParejasDeLaTarjeta | null
  /** null = el grupo ya no se rearma (torneo iniciado o grupos fijos). */
  asignacion: AsignacionDeLaTarjeta | null
  /** Tocar el nombre de un jugador abre «Cambiar a X por…». null = no se cambia desde acá. */
  onTocarJugador?: ((jugador: { id: string; nombre: string }) => void) | null
}

/** La tarjeta de un grupo (match o equipo) en el paso Grupos: cabecera, jugadores, agregar, anotador y hándicap. */
export function TarjetaDelGrupo({
  g, noun, isTeam, teamSize, capacidad, copa = null, aprobados, hayAprobados, tournamentStatus, notaGruposFijos, horaEditable,
  onSetTeeTime, onRenameGroup, onDeleteGroup, anotador, handicapDeParejas, asignacion, onTocarJugador = null,
}: Props) {
  const aprobado = (playerId: string) => !aprobados || aprobados.has(playerId)
  const enElGrupo = aprobadosEnElGrupo(g, aprobado)
  const lleno = grupoLleno(g, aprobado, capacidad)
  const completo = enElGrupo === teamSize
  const moviendo = asignacion?.moviendo ?? false
  const salida = anotador?.salidaDe.get(g.id) ?? null
  const candidatos = asignacion?.candidatos ?? []
  const hayCandidatos = candidatos.some((e) => e.jugadores.length > 0)
  const borrable = tournamentStatus !== 'closed' && !(notaGruposFijos && grupoConJuego(g))
  // Eliminar siempre pide confirmación en el modal de la app (no `window.confirm`, que en iOS se ve como alerta del sistema).
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false)
  const eliminarGrupo = () => setConfirmandoEliminar(true)
  const n = g.players.length
  const detalleEliminar = n > 0
    ? `${n} jugador${n !== 1 ? 'es' : ''} asignado${n !== 1 ? 's' : ''} quedará${n !== 1 ? 'n' : ''} sin ${noun}.`
    : `El ${noun} está vacío.`

  return (
    <div style={{ background: 'var(--bg)', border: '1px solid var(--border-md)', borderRadius: '10px', padding: '16px', minWidth: 0 }}>
      {/* LB-30: el nombre en su propia línea (uno largo ya no comparte fila con la hora). Antes de iniciar se renombra
       *  tocándolo (`NombreDelGrupoCampo`, decisión de Juanjo 07-dic); «Eliminar» va aparte, detrás de «⋯» de 44 px
       *  (sin basurero rojo suelto, DESIGN §13). Debajo, la hora. */}
      {horaEditable && borrable ? (
        <div style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 600, color: 'var(--text)' }}>
          <NombreDelGrupoCampo
            key={g.name}
            grupoId={g.id}
            nombre={g.name}
            onGuardar={onRenameGroup}
            eliminar={{ etiqueta: `Eliminar ${noun} ${g.name}`, deshabilitado: moviendo, onEliminar: eliminarGrupo }}
          />
        </div>
      ) : borrable ? (
        // Grupos fijos: un grupo sin juego todavía se puede sacar (no se renombra).
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', margin: '0 0 8px' }}>
          <h3 style={{ margin: 0, minWidth: 0, fontSize: '15px', fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>{g.name}</h3>
          <button
            type="button"
            aria-label={`Eliminar ${noun} ${g.name}`}
            disabled={moviendo}
            onClick={eliminarGrupo}
            style={{ flexShrink: 0, minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border-md)', background: 'transparent', color: 'var(--error-fg)', fontSize: '15px', fontWeight: 600, cursor: moviendo ? 'wait' : 'pointer', opacity: moviendo ? 0.5 : 1 }}
          >
            Eliminar
          </button>
        </div>
      ) : (
        <h3 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>
          {horaEditable
            ? <NombreDelGrupoCampo key={g.name} grupoId={g.id} nombre={g.name} onGuardar={onRenameGroup} />
            : g.name}
        </h3>
      )}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        {isTeam && (
          <span
            title={completo ? 'Completo' : `Debería tener ${teamSize} jugadores`}
            style={{
              fontSize: '13px', fontWeight: 700, padding: '1px 7px', borderRadius: '10px', flexShrink: 0,
              // Sin relleno: el verde y el oro como texto cumplen AA sobre --bg (4,8:1), no sobre su tinte (4,35 y 4,26).
              background: 'transparent',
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
      </div>
      {g.players.length === 0 && !asignacion ? (
        <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>Sin jugadores</div>
      ) : (
        g.players.map((gp) => (
          <div key={gp.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '15px', color: 'var(--text)', minHeight: asignacion ? '44px' : undefined, padding: asignacion ? 0 : '4px 0', borderTop: '1px solid var(--border)' }}>
            {/* El nombre largo se corta con «…» (en una línea, 360 px): el chip del equipo y la × de 44 px siguen a la vista. */}
            <span style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              {onTocarJugador && aprobado(gp.player_id) ? (
                // Primer toque del cambio: abre la hoja con los de su equipo (el segundo toque elige).
                <button
                  type="button"
                  aria-label={`Cambiar a ${gp.playerName}`}
                  title={gp.playerName}
                  disabled={moviendo}
                  onClick={() => onTocarJugador({ id: gp.player_id, nombre: gp.playerName })}
                  style={{
                    minWidth: '44px', maxWidth: '100%', minHeight: '44px', padding: 0, background: 'transparent', border: 'none', color: 'var(--text)',
                    fontSize: '15px', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    textDecoration: 'underline', textDecorationColor: 'var(--border-md)', textUnderlineOffset: '4px',
                    cursor: moviendo ? 'wait' : 'pointer', touchAction: 'manipulation',
                  }}
                >
                  {gp.playerName}
                </button>
              ) : (
                <span title={gp.playerName} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {gp.playerName}
                </span>
              )}
              {!aprobado(gp.player_id) && (
                // Pendiente de aprobación: está en el grupo pero no juega ni ocupa cupo hasta que se apruebe.
                <span style={{ flexShrink: 0, fontSize: '13px', fontWeight: 600, color: 'var(--status-warn-fg)', whiteSpace: 'nowrap' }}>
                  Pendiente
                </span>
              )}
            </span>
            {copa && (
              // Un equipo de nombre largo se corta dentro de su chip; no le quita todo el ancho al nombre.
              <span style={{ flexShrink: 0, maxWidth: '40%', display: 'inline-flex' }}>
                <ChipDelEquipo compacto lado={copa.ladoDe(gp.player_id)} lados={copa.lados} />
              </span>
            )}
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
            {asignacion.sinEquipo > 0
              ? textoSinEquipo(asignacion.sinEquipo)
              : `No quedan jugadores del otro equipo sin ${noun}.`}
          </div>
        ) : g.players.length === 0 && (
          <div style={{ fontSize: '13px', color: 'var(--text-2)', marginTop: '8px' }}>
            {hayAprobados ? `Todos los inscritos ya tienen ${noun}.` : 'Aún no hay inscritos. Agrégalos en la pestaña Inscritos.'}
          </div>
        )
      )}
      {anotador && g.players.length > 0 && salida && salida.primero.id !== g.id ? (
        // Uno por salida: el selector está en el primer grupo de la salida; este dice quién la anota.
        <AnotadorDeLaSalida
          grupoId={g.id}
          primero={salida.primero.nombre}
          nombreDelElegido={g.anotador_user_id ? anotador.nombres.get(g.anotador_user_id) ?? 'Otro usuario' : null}
          fuera={
            g.anotador_user_id != null && !anotador.noJuega(g.anotador_user_id)
            && !(anotador.candidatos.get(g.id) ?? []).some((c) => c.userId === g.anotador_user_id)
          }
          sinCuentas={anotador.sinCuentas(g.id)}
        />
      ) : anotador && g.players.length > 0 && (
        <AnotadorDelGrupoCampo
          otros={salida?.otros ?? []}
          sinCuentas={anotador.sinCuentas(g.id)}
          grupoId={g.id}
          nombre={g.name}
          anotadorUserId={g.anotador_user_id ?? null}
          candidatos={anotador.candidatos.get(g.id) ?? []}
          nombreDelElegido={g.anotador_user_id ? anotador.nombres.get(g.anotador_user_id) ?? null : null}
          guardando={anotador.guardando === g.id}
          enEspera={anotador.guardando != null && anotador.guardando !== g.id}
          onElegir={anotador.elegir}
          anotadorNoJuega={anotador.noJuega(g.anotador_user_id)}
          onElegirOtro={anotador.elegirOtro}
          motivoParaNoElegir={anotador.motivoParaNoElegir}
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
      <ConfirmModal
        isOpen={confirmandoEliminar}
        title={`¿Eliminar "${g.name}"?`}
        description={detalleEliminar}
        confirmText="Eliminar"
        cancelText="Cancelar"
        variant="danger"
        onCancel={() => setConfirmandoEliminar(false)}
        onConfirm={() => { setConfirmandoEliminar(false); onDeleteGroup(g.id) }}
      />
    </div>
  )
}
