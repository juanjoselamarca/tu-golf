'use client'

import { type ReactNode } from 'react'
import { formatoAdmiteHcpPct, hcpPctDelTorneo, hcpPctSugerido } from '@/golf/core/playing-handicap'
import { modoDeJuego } from '@/golf/core/rules'
import { resolveFormatoJuego } from '@/golf/formats'
import { ANCLA_HCP_DE_JUEGO, rutaEditarTorneo } from '@/golf/torneo/entrada-del-evento'
import { PildoraSugerido } from '@/components/PildoraSugerido'
import { buildInvitacionAlTorneoShare } from '@/golf/share/payload'
import { whatsappShareUrl } from '@/golf/share/whatsapp'
import type { unionPendienteDeLaUrl } from '@/lib/dos-formatos-cliente'
import type { DondeSeArregla } from '@/lib/data/tournaments/para-jugar'
import { useCapitanesDeLaCopa } from '../../hooks/useCapitanesDeLaCopa'
import { resumenDeLaPropuesta } from '../../hooks/matchesPropuestos'
import { resumenDeLosEquipos } from '../../hooks/equiposPropuestos'
import type { PropuestaDeEquiposDelPanel } from '../../hooks/usePropuestaDeEquipos'
import { EquiposPropuestos } from './EquiposPropuestos'
import type { PestanaDelPanel } from '../../hooks/usePestanaDelPanel'
import type { PropuestaDelPanel } from '../../hooks/usePropuestaDeMatches'
import type { ParaJugar } from '../../hooks/useParaJugar'
import type { useTorneoDosFormatos } from '../../hooks/useTorneoDosFormatos'
import type { useTournamentMembers } from '../../hooks/useTournamentMembers'
import type { Tournament } from '../../types'
import { CapitanesDeLaCopaVista, COPY_CAPITANES } from '../CapitanesDeLaCopaSection'
import { CupoSection } from '../CupoSection'
import { TarjetaDelEvento } from '../TarjetaDelEvento'
import { TorneoDosFormatosCard } from '../TorneoDosFormatosCard'
import { TournamentMembersCard } from '../TournamentMembersCard'
import { UnirEnEvento } from '../UnirEnEvento'
import { EnlaceDelPanel } from '../PiezasDelPaso'
import { CabezaDelTorneo } from './CabezaDelTorneo'
import { MatchesPropuestos } from './MatchesPropuestos'
import { irALaFila } from '../../hooks/irALaFila'
import { TextoEnUnaLinea, type AccionDeLaFila } from './FilaDelPanel'
import { SeccionParaJugar } from './SeccionParaJugar'
import { SeccionSiLoNecesitas, type FilaOpcional } from './SeccionSiLoNecesitas'
import { TarjetaDeInscripcion, type VarianteDeInscripcion } from './TarjetaDeInscripcion'

interface Props {
  tournament: Tournament
  status: string
  /** El nombre de la cancha (sin «(VARONES)»). */
  cancha: string | null
  paraJugar: ParaJugar | null
  errorDeLectura: { texto: string; onReintentar: () => void } | null
  inscripcion: {
    variante: VarianteDeInscripcion
    aprobados: number
    cupo: number | null
    portada: { slug: string; nombre: string } | null
    onAgregar: () => void
    onPegarLista: () => void
    onAbrir: () => void
    abriendo: boolean
  }
  irA: (p: PestanaDelPanel) => void
  /** Copa por equipos: hay fila de capitanes. */
  esCopa: boolean
  /** Cambia cuando cambian los inscritos o su equipo (los capitanes se releen). */
  claveDeCapitanes: string
  dosFormatos: ReturnType<typeof useTorneoDosFormatos>
  unionPendiente: ReturnType<typeof unionPendienteDeLaUrl>
  members: ReturnType<typeof useTournamentMembers>
  /** Los matches que la app propone (pantalla 7); null = nada que proponer. La fila «Matches y anotadores» la abre. */
  propuesta: {
    datos: PropuestaDelPanel
    /** Los nombres de los dos equipos de la copa. */
    equipos: { A: string; B: string }
    /** Escribe la propuesta; true = quedó armada (la pantalla se cierra). */
    onUsar: () => Promise<boolean>
    ocupado: boolean
    /** La pantalla «Matches» está abierta (`useVerLaPropuesta`, en el panel: Revisar e iniciar también la abre). */
    abierta: boolean
    onAbrir: () => void
    onCerrar: () => void
  } | null
  /** Los equipos que la app propone (pantalla 12); null = nada que proponer. La fila «Parejas/Equipos y anotadores» la abre. */
  equipos: {
    datos: PropuestaDeEquiposDelPanel
    /** Escribe la propuesta; true = quedó armada (la pantalla se cierra). */
    onUsar: () => Promise<boolean>
    ocupado: boolean
    abierta: boolean
    onAbrir: () => void
    onCerrar: () => void
  } | null
}

/**
 * El panel antes de iniciar (diseño v4, pantallas 4, 8 y 10): cabeza, inscripción, «Para jugar · Obligatorio» y «Si lo
 * necesitas · Opcional». Cada fila lleva a lo que ya existe; lo de la pestaña Preparar que el mockup no muestra
 * (cupo, administradores, el evento de dos formatos) se abre desde su fila. El pie va aparte (`PieDeInicio`).
 */
/**
 * La fila «Bases del torneo». En un evento la lista la arma el comité: un tope de inscritos no aplica (simulación LB
 * Open 09-dic) y la fila lleva a los inscritos. Mientras se lee si es de un evento, la fila espera: ni navega ni
 * despliega, y su detalle no afirma un cupo que quizás no aplica. Si la lectura falló tampoco se ofrece el cupo
 * (podría ser de un evento): el aviso con su «Reintentar» va arriba en el mismo panel.
 */
export function lasBases(
  d: { cargando: boolean; errorDeCarga: boolean; enEvento: boolean; cupo: number | null },
  hacer: { cupo: ReactNode; aLosInscritos: () => void },
): Pick<FilaOpcional, 'detalle' | 'contenido' | 'ir'> {
  if (d.enEvento) return { detalle: 'Lista del comité · sin cupo', ir: { tipo: 'tocar', onTocar: hacer.aLosInscritos } }
  if (d.cargando) return { detalle: 'Revisando…', ir: { tipo: 'info' } }
  // Sin saber si es de un evento no se ofrece el cupo (en un evento no aplica). El error y su «Reintentar» van arriba en el
  // mismo panel; acá solo no se afirma nada.
  if (d.errorDeCarga) return { detalle: 'No se pudo revisar', ir: { tipo: 'info' } }
  return { detalle: d.cupo != null ? `Cupo ${d.cupo}` : 'Sin cupo', contenido: hacer.cupo }
}

/**
 * La fila «Hándicap de juego» (mockup v4-04): el % con que se juega y la flecha a «Editar torneo», directo al control
 * (se cambia hasta iniciar). «sugerido» si es el que la app propone para el formato (`hcpPctSugerido`): la columna
 * nace en 100, así que no hay cómo saber si el organizador lo eligió; coincidir con el sugerido es lo que se muestra.
 * Gross: no hay fila (no se reparten golpes). Bola compartida: tampoco (el equipo tiene su propia asignación y el %
 * no se elige).
 */
export function laFilaDelHcp(
  t: Pick<Tournament, 'slug' | 'modo_juego' | 'hcp_pct' | 'format' | 'formato_juego'>,
): FilaOpcional | null {
  if (modoDeJuego(t.modo_juego) !== 'neto' || !formatoAdmiteHcpPct(t)) return null
  const pct = hcpPctDelTorneo(t)
  const texto = `${pct} % del HCP`
  return {
    clave: 'hcp',
    titulo: 'Hándicap de juego',
    detalle: pct === hcpPctSugerido(resolveFormatoJuego(t)) ? <><TextoEnUnaLinea texto={texto} /><PildoraSugerido /></> : texto,
    ir: { tipo: 'ir', href: rutaEditarTorneo(t.slug, ANCLA_HCP_DE_JUEGO) },
  }
}

export function PanelAntesDeIniciar(p: Props) {
  const { tournament: t, irA, propuesta, equipos } = p
  const accionDe = (donde: DondeSeArregla): AccionDeLaFila => {
    if (donde === 'editar') return { tipo: 'ir', href: rutaEditarTorneo(t.slug) }
    // Sin propuesta (se acaba de armar en otro teléfono) la fila lleva a Grupos, donde se ve lo que quedó.
    return { tipo: 'tocar', onTocar: () => irALaFila(donde, { irA, editar: () => {}, abrirPropuesta: propuesta?.onAbrir ?? equipos?.onAbrir ?? null }) }
  }
  const invitacion = buildInvitacionAlTorneoShare({ tournamentName: t.name, slug: t.slug, portada: p.inscripcion.portada })
  const vinculo = p.dosFormatos.vinculo

  const bases: FilaOpcional = {
    clave: 'bases',
    titulo: 'Bases del torneo',
    ...lasBases({ cargando: p.dosFormatos.cargando, errorDeCarga: p.dosFormatos.errorDeCarga, enEvento: vinculo != null, cupo: p.inscripcion.cupo }, {
      cupo: <CupoSection slug={t.slug} initialMax={t.max_players ?? null} approvedCount={p.inscripcion.aprobados} />,
      aLosInscritos: () => irA('inscritos'),
    }),
  }
  const hcp = laFilaDelHcp(t)
  // Lo que existe hoy y no es para jugar (decisión CTO 17-dic): la hoja de salida, los administradores y el evento.
  const herramientas: FilaOpcional = {
    clave: 'herramientas',
    titulo: 'Herramientas',
    detalle: 'Hoja de salida, administradores, evento',
    fin: 'mas',
    contenido: (
      <>
        <EnlaceDelPanel href={`/organizador/${t.slug}/salida`}>Hoja de salida</EnlaceDelPanel>
        <TournamentMembersCard members={p.members} />
        {vinculo && <TarjetaDelEvento vinculo={vinculo} torneoId={t.id} />}
        <UnirEnEvento dos={p.dosFormatos} tournamentName={t.name} unionPendiente={p.unionPendiente} sinEmpezar />
      </>
    ),
  }

  return (
    <>
      <CabezaDelTorneo nombre={t.name} cancha={p.cancha} fecha={t.date_start ?? null} />
      <TarjetaDeInscripcion {...p.inscripcion} hrefInvitar={whatsappShareUrl(invitacion)} />
      {/* Una unión al evento que no alcanzó a hacerse (o el evento que no se pudo leer) se avisa a la vista. */}
      {!vinculo && (p.unionPendiente || p.dosFormatos.errorDeCarga) && (
        <div style={{ marginTop: 16 }}>
          <TorneoDosFormatosCard dos={p.dosFormatos} tournamentName={t.name} unionPendiente={p.unionPendiente} />
        </div>
      )}
      <SeccionParaJugar paraJugar={p.paraJugar} errorDeLectura={p.errorDeLectura} accionDe={accionDe} />
      {propuesta && (
        <MatchesPropuestos
          abierto={propuesta.abierta}
          onCerrar={propuesta.onCerrar}
          resumen={resumenDeLaPropuesta({
            inscripcionCerrada: p.inscripcion.variante === 'cerrada', aprobados: p.inscripcion.aprobados, cupo: p.inscripcion.cupo,
            matches: propuesta.datos.filas.length, equipos: [propuesta.equipos.A, propuesta.equipos.B],
          })}
          filas={propuesta.datos.filas}
          columna={propuesta.datos.columna}
          equipos={propuesta.equipos}
          ocupado={propuesta.ocupado}
          onCambiar={() => { propuesta.onCerrar(); irA('grupos') }}
          onUsar={() => { void propuesta.onUsar().then((ok) => { if (ok) propuesta.onCerrar() }) }}
        />
      )}
      {equipos && (
        <EquiposPropuestos
          abierto={equipos.abierta}
          onCerrar={equipos.onCerrar}
          resumen={resumenDeLosEquipos(equipos.datos.propuesta, {
            inscripcionCerrada: p.inscripcion.variante === 'cerrada', aprobados: p.inscripcion.aprobados, cupo: p.inscripcion.cupo, unidad: equipos.datos.unidad,
          })}
          filas={equipos.datos.filas}
          conHcp={equipos.datos.conHcp}
          errorDeHcp={equipos.datos.conHcp && equipos.datos.hcp.estado === 'error'}
          onReintentarHcp={equipos.datos.reintentarHcp}
          sinEquipo={equipos.datos.propuesta.sinEquipo.map((j) => j.nombre)}
          unidad={equipos.datos.unidad}
          trio={equipos.datos.propuesta.candidatoAlTrio ? {
            aprobados: equipos.datos.aprobados, nombre: equipos.datos.propuesta.candidatoAlTrio.nombre, conOficial: equipos.datos.conOficial,
            eleccion: equipos.datos.eleccion, equipo: equipos.datos.propuesta.equipos.find((e) => e.trio)?.nombre ?? null, elegir: equipos.datos.elegir,
          } : null}
          ocupado={equipos.ocupado}
          onCambiar={() => { equipos.onCerrar(); irA('grupos') }}
          onUsar={() => { void equipos.onUsar().then((ok) => { if (ok) equipos.onCerrar() }) }}
        />
      )}
      {p.esCopa ? (
        <SiLoNecesitasConCapitanes slug={t.slug} clave={p.claveDeCapitanes} antes={[bases, hcp]} despues={[herramientas]} />
      ) : (
        <SeccionSiLoNecesitas filas={[bases, hcp, herramientas].filter((f): f is FilaOpcional => f != null)} />
      )}
    </>
  )
}

/** Copa: la fila de capitanes, con el capitán de cada equipo y su selector debajo (`CapitanesDeLaCopaVista`). */
function SiLoNecesitasConCapitanes({ slug, clave, antes, despues }: {
  slug: string; clave: string; antes: Array<FilaOpcional | null>; despues: FilaOpcional[]
}) {
  const capitanes = useCapitanesDeLaCopa(slug, clave)
  const nombres = capitanes.equipos
    .map((e) => e.jugadores.find((j) => j.id === e.capitanId)?.nombre ?? null)
    .filter((n): n is string => n != null)
  const detalle: ReactNode = capitanes.cargando ? '…'
    : !capitanes.disponible || capitanes.error ? COPY_CAPITANES.noDisponible
      : nombres.length > 0 ? nombres.join(' · ') : 'Sin capitanes'
  const fila: FilaOpcional = { clave: 'capitanes', titulo: 'Capitanes', detalle, contenido: <CapitanesDeLaCopaVista capitanes={capitanes} /> }
  return <SeccionSiLoNecesitas filas={[...antes, fila, ...despues].filter((f): f is FilaOpcional => f != null)} />
}
