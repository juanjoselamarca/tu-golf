'use client'

import { useState } from 'react'
import { ConfirmModal } from '@/components/ConfirmModal'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { ordenarPorEquipo } from '@/golf/torneo/orden-por-equipo'
import { textoDeLaVentaja, ventajaDelMatch } from '@/golf/torneo/ventaja-del-match'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { aprobadosEnElGrupo, grupoLleno, textoSinEquipo, type CandidatosDeUnEquipo, type TrioDelGrupo } from '../hooks/candidatosPorEquipo'
import { grupoConJuego } from '../hooks/useGroups'
import type { AnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import { inputStyle } from '../styles'
import type { TournamentGroup } from '../types'
import type { HcpDeJuegoDelMatch } from '../hooks/useHcpDeJuegoDelMatch'
import { AnotadorDelGrupoCampo, AnotadorDeLaSalida } from './AnotadorDelGrupoCampo'
import { FilaDelJugadorDelGrupo, type HcpDelJugadorEnElMatch } from './FilaDelJugadorDelGrupo'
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

/** Copa por equipos: el equipo de cada jugador (barra de su color y su nombre bajo el del jugador). */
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
  /** El trío de un scramble de parejas (`trioDeLosGrupos`); `sin_hcp`: le falta su HCP a mano. */
  trio?: TrioDelGrupo
  /** Copa por equipos; null = no es copa (sin equipo en la fila). */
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
  /** null = el grupo no se borra a mano (con llave). */
  onDeleteGroup: ((groupId: string) => void) | null
  anotador: AnotadorDeGrupos | null
  handicapDeParejas: HandicapDeParejasDeLaTarjeta | null
  /** null = el grupo ya no se rearma (torneo iniciado o grupos fijos). */
  asignacion: AsignacionDeLaTarjeta | null
  /** Tocar el nombre de un jugador abre «Cambiar a X por…». null = no se cambia desde acá. */
  onTocarJugador?: ((jugador: { id: string; nombre: string }) => void) | null
  /** Match play neto: el HCP con que cada inscrito juega el match (`useHcpDeJuegoDelMatch`); null = no se muestra. */
  hcpDeJuego?: HcpDeJuegoDelMatch | null
  /** «Falta índice»: ir a escribirlo. null = solo se lee. */
  onFaltaIndice?: ((playerId: string) => void) | null
}

/** La tarjeta de un grupo (match o equipo) en el paso Grupos: cabecera, jugadores, agregar, anotador y hándicap. */
export function TarjetaDelGrupo({
  g, noun, isTeam, teamSize, capacidad, trio = null, copa = null, aprobados, hayAprobados, tournamentStatus, notaGruposFijos, horaEditable,
  onSetTeeTime, onRenameGroup, onDeleteGroup, anotador, handicapDeParejas, asignacion, onTocarJugador = null, hcpDeJuego = null, onFaltaIndice = null,
}: Props) {
  const aprobado = (playerId: string) => !aprobados || aprobados.has(playerId)
  const enElGrupo = aprobadosEnElGrupo(g, aprobado)
  const lleno = grupoLleno(g, aprobado, capacidad)
  // El trío de un scramble de parejas (su tope es 3, `capacidadDeLosGrupos`) está completo de a 3: «3/3», no «3/2».
  const completo = enElGrupo === teamSize || (capacidad != null && enElGrupo > teamSize && enElGrupo <= capacidad)
  const esperados = completo ? enElGrupo : teamSize
  // Trío con % personalizados y sin HCP a mano: lo que falta es su HCP, no un jugador menos.
  const faltaHcpDelTrio = isTeam && trio === 'sin_hcp'
  const moviendo = asignacion?.moviendo ?? false
  const salida = anotador?.salidaDe.get(g.id) ?? null
  const candidatos = asignacion?.candidatos ?? []
  const hayCandidatos = candidatos.some((e) => e.jugadores.length > 0)
  const borrable = onDeleteGroup != null && tournamentStatus !== 'closed' && !(notaGruposFijos && grupoConJuego(g))
  // Eliminar siempre pide confirmación en el modal de la app (no `window.confirm`, que en iOS se ve como alerta del sistema).
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false)
  const eliminarGrupo = () => setConfirmandoEliminar(true)
  const n = g.players.length
  // Copa: el equipo 1 siempre arriba, en todos los matches (inbox Juanjo 10-dic e9ac46ab).
  const jugadores = copa ? ordenarPorEquipo(g.players, (gp) => copa.ladoDe(gp.player_id)) : g.players
  // Match play neto de dos: quién da golpes y cuántos, con el HCP de juego de cada uno (nada se calcula acá).
  const enJuego = jugadores.filter((gp) => aprobado(gp.player_id))
  // Con un sin índice no hay ventaja que decir: su número no existe todavía.
  const ventaja = hcpDeJuego && enJuego.length === 2 && !enJuego.some((gp) => hcpDeJuego(gp.player_id)?.sinIndice)
    ? ventajaDelMatch(hcpDeJuego(enJuego[0].player_id)?.hcp, hcpDeJuego(enJuego[1].player_id)?.hcp)
    : null
  const hcpDelMatch = (playerId: string): HcpDelJugadorEnElMatch | null => {
    if (!hcpDeJuego || !aprobado(playerId)) return null
    const lado = enJuego.length === 2 ? (enJuego[0].player_id === playerId ? 'a' : 'b') : null
    const dato = hcpDeJuego(playerId)
    return {
      hcp: dato && !dato.sinIndice ? dato.hcp : null,
      sinIndice: dato?.sinIndice ?? false,
      ventaja: lado ? textoDeLaVentaja(ventaja, lado) : null,
      recibe: lado != null && ventaja?.recibe === lado,
    }
  }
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
            title={faltaHcpDelTrio ? 'Falta el HCP del equipo: fíjalo a mano' : completo ? 'Completo' : `Debería tener ${esperados} jugadores`}
            style={{
              fontSize: '13px', fontWeight: 700, padding: '1px 7px', borderRadius: '10px', flexShrink: 0,
              // Sin relleno: el verde y el oro como texto cumplen AA sobre --bg (4,8:1), no sobre su tinte (4,35 y 4,26).
              background: 'transparent',
              color: completo ? 'var(--status-live-fg)' : 'var(--brand-on-bg)',
              border: `1px solid ${completo ? 'rgba(34,197,94,0.3)' : 'var(--border-md)'}`,
            }}
          >
            {faltaHcpDelTrio ? `${enElGrupo}/${enElGrupo} · falta HCP` : `${enElGrupo}/${esperados}`}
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
        <>
          {jugadores.map((gp) => {
            const lado = copa ? copa.ladoDe(gp.player_id) : null
            return (
              <FilaDelJugadorDelGrupo
                key={gp.id}
                nombre={gp.playerName}
                grupo={g.name}
                aprobado={aprobado(gp.player_id)}
                equipo={copa ? { lado, nombre: lado ? copa.lados[lado].nombre : '' } : undefined}
                match={hcpDelMatch(gp.player_id)}
                onFaltaIndice={onFaltaIndice ? () => onFaltaIndice(gp.player_id) : null}
                moviendo={moviendo}
                onTocar={onTocarJugador ? () => onTocarJugador({ id: gp.player_id, nombre: gp.playerName }) : null}
                onSacar={asignacion ? () => asignacion.mover(gp.player_id, '') : null}
              />
            )
          })}
          {ventaja?.recibe === null && (
            <div style={{ fontSize: '15px', lineHeight: 1.35, color: 'var(--text)', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
              Mismo HCP: juegan sin golpes.
            </div>
          )}
        </>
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
      {anotador && g.players.length > 0 && salida && salida.primero.id !== g.id
        && (g.anotador_user_id ?? null) === salida.primero.anotadorUserId ? (
        // Uno por salida: el selector está en el primer grupo de la salida; este dice quién la anota. Si no comparte su
        // anotador (llegó después a la salida), lleva su propio selector: elegir escribe en toda la salida.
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
          jugadores={enElGrupo}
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
        onConfirm={() => { setConfirmandoEliminar(false); onDeleteGroup?.(g.id) }}
      />
    </div>
  )
}
