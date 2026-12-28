'use client'

import { useState, type ComponentProps } from 'react'
import { Clock, Plus, Repeat } from '@/components/icons'
import { AvisoDeAnotadores } from './AvisoDeAnotadores'
import { salidasSinAnotador } from '../hooks/salidasSinAnotador'
import type { CandidatosDelGrupo, CandidatosDeUnEquipo, TrioDelGrupo } from '../hooks/candidatosPorEquipo'
import { inputStyle } from '../styles'
import type { TournamentGroup } from '../types'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import type { AnotadorDeGrupos } from '../hooks/useAnotadorDeGrupos'
import { TarjetaDelGrupo, type CopaDeLaTarjeta } from './TarjetaDelGrupo'
import { ArmadoRapido } from './ArmadoRapido'
import { CambiarJugadorSheet } from './CambiarJugadorSheet'
import type { CandidatoAlCambio } from '../hooks/cambioDeJugadores'
import { HORA_DE_INICIO_POR_DEFECTO, MAX_GRUPOS_POR_SALIDA, unidadDelGrupo } from '@/golf/torneo/salidas'
import type { HcpDeJuegoDelMatch } from '../hooks/useHcpDeJuegoDelMatch'

interface Props {
  tournamentStatus: string
  groups: TournamentGroup[]
  creatingGroup: boolean
  /** null = los grupos no se agregan a mano (con llave: los arma la llave). */
  onCreateGroup: (() => void) | null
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
  /** El nombre de un grupo, a mano. false = no se guardó. */
  onRenameGroup: (groupId: string, nombre: string) => Promise<boolean>
  /** Quién anota cada grupo, antes de iniciar. null = ya no se elige acá (torneo iniciado). */
  anotador: AnotadorDeGrupos | null
  /** Inscritos aprobados (ids): el aviso de «falta elegir quién anota» cuenta los mismos grupos que el inicio. */
  aprobados?: ReadonlySet<string>
  /** Match play: cada grupo es un match (toda la sección dice «match»). */
  esMatchPlay: boolean
  /** null = los grupos no se borran a mano (con llave: los arma la llave). */
  onDeleteGroup: ((groupId: string) => void) | null
  /** Con los grupos fijos (`notaDeGruposFijos`), por qué: no se crean grupos ni se borra uno con tarjeta o
   *  jugadores (#810). `null` = todavía se rearman. */
  notaGruposFijos: string | null
  /** En formatos de equipo (scramble/best ball/foursome), el grupo ES el
   *  equipo: la sección se re-etiqueta y valida el tamaño esperado. */
  isTeam: boolean
  teamSize: number
  /** Máximo de jugadores de cada grupo (`capacidadDeLosGrupos`); null = sin tope. */
  capacidadDelGrupo?: (g: TournamentGroup) => number | null
  /** El trío de un scramble de parejas (`trioDeLosGrupos`): «una puede ser de 3» y su tarjeta. */
  trioDelGrupo?: (g: TournamentGroup) => TrioDelGrupo
  /** Copa por equipos: cada tarjeta muestra el equipo de cada jugador. null = no es copa. */
  copa?: CopaDeLaTarjeta | null
  /** Match play neto: el HCP con que cada inscrito juega el match (`useHcpDeJuegoDelMatch`); null = no se muestra. */
  hcpDeJuego?: HcpDeJuegoDelMatch | null
  /** «Falta índice» en un match: ir a escribirlo. null = solo se lee. */
  onFaltaIndice?: ((playerId: string) => void) | null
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
  /** Atajos del armado («Armar matches», parejas de a dos, horarios y anotadores). null = ya no se rearma. */
  armado?: ComponentProps<typeof ArmadoRapido> | null
  /** Cambiar a un jugador por otro con dos toques. null = ya no se rearma. */
  cambio?: {
    candidatos: (playerId: string) => CandidatoAlCambio[]
    onCambiar: (a: string, b: string, bGrupoId: string | null) => Promise<boolean>
    guardando: boolean
  } | null
  /** El organizador: el aviso de anotadores ofrece «Anota el organizador» en una salida donde nadie tiene cuenta. */
  organizerId?: string | null
  /** Copa/parejas: el botón del bloque de horarios pone horas Y un anotador por salida (un solo camino). null = solo horas. */
  ponerHorarios?: { onPoner: () => void; poniendo: boolean } | null
}

/** Sección de grupos de salida: crear grupo, generar horarios, cards de grupo.
 *  Extraído verbatim de JugadoresPanel. */
export function GroupsSection({
  tournamentStatus, groups,
  creatingGroup, onCreateGroup,
  teeStartTime, setTeeStartTime, teeInterval, setTeeInterval,
  generatingTees, onGenerateTeeTimes, gruposPorSalida, setGruposPorSalida, onSetTeeTime, onRenameGroup, anotador, aprobados, esMatchPlay,
  onDeleteGroup, notaGruposFijos,
  isTeam, teamSize, capacidadDelGrupo = () => null, trioDelGrupo = () => null, copa = null, hcpDeJuego = null, onFaltaIndice = null, handicapDeParejas, asignacion = null, armado = null, cambio = null,
  organizerId = null, ponerHorarios = null,
}: Props) {
  // El jugador tocado en su tarjeta: abre «Cambiar a X por…».
  const [cambiando, setCambiando] = useState<{ id: string; nombre: string } | null>(null)
  // Un movimiento a la vez: el doble toque con guante no manda dos asignaciones cruzadas.
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const mover = async (playerId: string, groupId: string) => {
    if (!asignacion || moviendo) return
    setMoviendo(playerId)
    try { await asignacion.onAsignar(playerId, groupId) } finally { setMoviendo(null) }
  }
  const quedanSinGrupo = asignacion?.sinGrupo.reduce((n, e) => n + e.jugadores.length, 0) ?? 0
  const hayAprobados = !aprobados || aprobados.size > 0
  // Una sola palabra para la sección entera: en match play cada grupo es un match; en equipos, un equipo.
  const { uno: noun, varios: nouns } = unidadDelGrupo(esMatchPlay, isTeam, teamSize)
  const Nouns = nouns[0].toUpperCase() + nouns.slice(1)
  // Scramble de parejas con un equipo de 3 (trio-de-parejas.ts): el encabezado no dice solo «de 2».
  const hayTrio = groups.some((g) => trioDelGrupo(g) != null)
  // Anotador: todo o nada (`motivoAnotadores`). Con algunos elegidos y otros no, se dice acá cuántos faltan.
  // Cuenta como el inicio: solo los grupos con algún inscrito aprobado.
  const conJugadores = groups.filter((g) => g.players.some((p) => !aprobados || aprobados.has(p.player_id)))
  const salidasSinQuienAnote = anotador ? salidasSinAnotador(conJugadores, anotador.candidatos, organizerId, anotador.sinCuentas) : []
  // Con inscritos por armar, el camino principal es el atajo («Armar matches», «Sin pareja»): el vacío no manda a «Agregar».
  const quedanPorArmar = !!armado && ((armado.copa?.libres ?? 0) > 0 || (armado.parejas?.sinPareja.length ?? 0) > 0)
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
        {isTeam || esMatchPlay ? `${Nouns} (${groups.length})` : `Grupos de salida (${groups.length})`}
      </h2>
      {isTeam && (
        <div style={{ fontSize: '13px', color: 'var(--text-2)', margin: '0 0 20px' }}>
          Cada {noun} es de {teamSize} jugador{teamSize !== 1 ? 'es' : ''}{hayTrio ? '; una puede ser de 3' : ''}.
        </div>
      )}

      {/* Crear grupo: mientras los grupos se puedan rearmar (antes del inicio). Con los grupos fijos nadie
       *  podría poblar uno nuevo: en su lugar, la nota de por qué (#810). */}
      {notaGruposFijos && tournamentStatus !== 'closed' && (
        <p style={{ fontSize: '13px', color: 'var(--text-2)', margin: '0 0 20px' }}>{notaGruposFijos}</p>
      )}
      {armado && <ArmadoRapido {...armado} />}

      {/* Horarios (y, en copa/parejas, un anotador por salida): UN solo camino, con los parámetros a la vista. */}
      {horaEditable && groups.length > 0 && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '20px', padding: '16px', background: 'var(--bg)', borderRadius: '10px', border: '1px solid var(--border)' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)', marginBottom: '6px' }}>Hora inicio</label>
            <input
              type="time"
              value={teeStartTime}
              onChange={(e) => setTeeStartTime(e.target.value)}
              placeholder={HORA_DE_INICIO_POR_DEFECTO}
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
            onClick={ponerHorarios ? ponerHorarios.onPoner : onGenerateTeeTimes}
            disabled={ponerHorarios ? ponerHorarios.poniendo : generatingTees}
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
            {ponerHorarios
              ? (ponerHorarios.poniendo ? 'Poniendo horarios…' : <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Clock size={16} aria-hidden="true" />Poner horarios y anotadores</span>)
              : generatingTees ? 'Generando...' : `Generar horarios (${groups.length} ${groups.length !== 1 ? nouns : noun})`}
          </button>
          {ponerHorarios && (
            <p style={{ flexBasis: '100%', margin: 0, fontSize: '13px', lineHeight: 1.45, color: 'var(--text-2)' }}>
              {gruposPorSalida === 1
                ? `Cada ${noun} sale a su hora y lo anota un jugador con cuenta de ese ${noun}.`
                : `Cada salida lleva ${gruposPorSalida} ${nouns} a la misma hora y la anota un jugador de esa salida u otro usuario de Golfers+ que no juegue. Se respeta el anotador que ya elegiste.`}
            </p>
          )}
        </div>
      )}

      {/* Aviso de anotadores fuera de la grilla (no como una celda más): nombra cada salida sin anotador. */}
      {anotador && (
        <AvisoDeAnotadores
          salidas={salidasSinQuienAnote}
          guardando={anotador.guardando != null}
          onAnotaElOrganizador={organizerId ? (grupoId) => void anotador.elegirSalida(grupoId, organizerId) : null}
        />
      )}

      {/* Group cards */}
      {groups.length === 0 ? (
        !quedanPorArmar && (
          <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-2)', fontSize: '13px' }}>
            {`Sin ${nouns} aún. Agrega uno abajo y llénalo con los inscritos.`}
          </div>
        )
      ) : (
        <>
        {/* Cambiar a alguien es tocar su nombre: la pista queda fija sobre la grilla (también con todos ya armados),
         *  en texto de lectura, no en gris de borde: se tiene que leer al sol. */}
        {cambio && groups.some((g) => g.players.length > 0) && (
          <p style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 12px', fontSize: '14px', color: 'var(--text-2)' }}>
            <Repeat size={18} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text)' }} />
            Toca un nombre para cambiarlo por otro
          </p>
        )}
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
              capacidad={capacidadDelGrupo(g)}
              trio={trioDelGrupo(g)}
              copa={copa}
              hcpDeJuego={hcpDeJuego}
              onFaltaIndice={onFaltaIndice}
              aprobados={aprobados}
              hayAprobados={hayAprobados}
              tournamentStatus={tournamentStatus}
              notaGruposFijos={notaGruposFijos}
              horaEditable={horaEditable}
              onSetTeeTime={onSetTeeTime}
              onRenameGroup={onRenameGroup}
              onDeleteGroup={onDeleteGroup}
              anotador={anotador}
              handicapDeParejas={handicapDeParejas}
              asignacion={asignacion ? {
                ...(asignacion.delGrupo ? asignacion.delGrupo(g) : { candidatos: asignacion.sinGrupo, sinEquipo: 0 }),
                quedanSinGrupo,
                moviendo: moviendo != null,
                mover: (playerId, groupId) => void mover(playerId, groupId),
              } : null}
              onTocarJugador={cambio ? setCambiando : null}
            />
          ))}
        </div>
        </>
      )}

      {cambio && cambiando && (
        <CambiarJugadorSheet
          jugador={cambiando}
          noun={noun}
          candidatos={cambio.candidatos(cambiando.id)}
          guardando={cambio.guardando}
          onCerrar={() => setCambiando(null)}
          onElegir={(c) => {
            void cambio.onCambiar(cambiando.id, c.id, c.grupoId).then((ok) => { if (ok) setCambiando(null) })
          }}
        />
      )}

      {/* Agregar: un toque, la app le pone nombre y orden («Match 7»). La hora la da el bloque de horarios o la card. */}
      {tournamentStatus !== 'closed' && !notaGruposFijos && onCreateGroup && (
        <button
          type="button"
          onClick={onCreateGroup}
          disabled={creatingGroup}
          aria-busy={creatingGroup}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%', marginTop: '12px',
            background: 'transparent', color: 'var(--brand-on-bg)', fontWeight: 600, fontSize: '15px', minHeight: '48px',
            borderRadius: '10px', border: '1.5px dashed var(--border-md)',
            cursor: creatingGroup ? 'wait' : 'pointer', opacity: creatingGroup ? 0.6 : 1,
          }}
        >
          <Plus size={18} aria-hidden="true" />
          {creatingGroup ? 'Agregando…' : `Agregar ${noun}`}
        </button>
      )}
    </div>
  )
}
