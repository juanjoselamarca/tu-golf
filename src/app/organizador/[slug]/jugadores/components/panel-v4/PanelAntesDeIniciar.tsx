'use client'

import type { ReactNode } from 'react'
import { hcpPctDelTorneo } from '@/golf/core/playing-handicap'
import { modoDeJuego } from '@/golf/core/rules'
import { isSharedBallFormat, resolveFormatoJuego } from '@/golf/formats'
import { buildInvitacionAlTorneoShare } from '@/golf/share/payload'
import { shareableText } from '@/golf/share/whatsapp'
import type { unionPendienteDeLaUrl } from '@/lib/dos-formatos-cliente'
import type { DondeSeArregla } from '@/lib/data/tournaments/para-jugar'
import { useCapitanesDeLaCopa } from '../../hooks/useCapitanesDeLaCopa'
import type { PestanaDelPanel } from '../../hooks/usePestanaDelPanel'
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
import type { AccionDeLaFila } from './FilaDelPanel'
import { PildoraSugerido } from './FilaDelPanel'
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
}

/**
 * El panel antes de iniciar (diseño v4, pantallas 4, 8 y 10): cabeza, inscripción, «Para jugar · Obligatorio» y «Si lo
 * necesitas · Opcional». Cada fila lleva a lo que ya existe; lo de la pestaña Preparar que el mockup no muestra
 * (cupo, administradores, el evento de dos formatos) se abre desde su fila. El pie va aparte (`PieDeInicio`).
 */
export function PanelAntesDeIniciar(p: Props) {
  const { tournament: t, irA } = p
  const accionDe = (donde: DondeSeArregla): AccionDeLaFila =>
    donde === 'editar' ? { tipo: 'ir', href: `/organizador/${t.slug}/editar` } : { tipo: 'tocar', onTocar: () => irA(donde) }
  const invitacion = buildInvitacionAlTorneoShare({ tournamentName: t.name, slug: t.slug, portada: p.inscripcion.portada })
  const vinculo = p.dosFormatos.vinculo
  const formato = resolveFormatoJuego(t)

  const bases: FilaOpcional = {
    clave: 'bases',
    titulo: 'Bases del torneo',
    detalle: vinculo ? 'Lista del comité · sin cupo' : p.inscripcion.cupo != null ? `Cupo ${p.inscripcion.cupo}` : 'Sin cupo',
    // En un evento la lista la arma el comité: un tope de inscritos no aplica (simulación LB Open 09-dic). Sin saber
    // todavía si es de un evento, no se ofrece.
    contenido: !vinculo && !p.dosFormatos.cargando && !p.dosFormatos.errorDeCarga
        ? <CupoSection slug={t.slug} initialMax={t.max_players ?? null} approvedCount={p.inscripcion.aprobados} />
        : undefined,
    ir: { tipo: 'tocar', onTocar: () => irA('inscritos') },
  }
  const hcp: FilaOpcional | null = modoDeJuego(t.modo_juego) === 'neto' ? {
    clave: 'hcp',
    titulo: 'Hándicap de juego',
    detalle: <>{hcpPctDelTorneo(t)} % del HCP{t.hcp_pct == null && <PildoraSugerido />}</>,
    // El HCP de la pareja (bola compartida) se fija en los grupos; el de cada jugador, en los inscritos.
    ir: { tipo: 'tocar', onTocar: () => irA(isSharedBallFormat(formato) ? 'grupos' : 'inscritos') },
  } : null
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
      <TarjetaDeInscripcion {...p.inscripcion} hrefInvitar={`https://wa.me/?text=${encodeURIComponent(shareableText(invitacion))}`} />
      {/* Una unión al evento que no alcanzó a hacerse (o el evento que no se pudo leer) se avisa a la vista. */}
      {!vinculo && (p.unionPendiente || p.dosFormatos.errorDeCarga) && (
        <div style={{ marginTop: 16 }}>
          <TorneoDosFormatosCard dos={p.dosFormatos} tournamentName={t.name} unionPendiente={p.unionPendiente} />
        </div>
      )}
      <SeccionParaJugar paraJugar={p.paraJugar} errorDeLectura={p.errorDeLectura} accionDe={accionDe} />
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
