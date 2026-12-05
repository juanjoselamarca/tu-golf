// src/components/mi-golf/CompetenciaTab.tsx
import type { PosicionEnLaRonda } from '@/golf/ronda-libre/progreso-de-ronda'
import Link from 'next/link'
import { Flag, Trophy, Check } from '@/components/icons'
import TournamentCardMenu from '@/components/TournamentCardMenu'
import type { RondaLibre, ComunidadMensaje } from '@/lib/mi-golf/types'
import type { MejorDelMes } from '@/golf/stats/mejor-del-mes'
import type { PlayingTournament, OrganizingTournament, FinishedTournament } from '@/lib/mi-golf/dashboard-derive'
import { textoVsPar } from '@/golf/share/vs-par'
import { fechaDeCalendario } from '@/lib/format'
import { ROTULO_INDICE, CTA_SIN_INDICE, type IndiceVisible } from '@/golf/core/indice-visible'
import { RUTA_EDITAR_INDICE } from '@/lib/rutas'
import { UltimaRondaHero } from '@/components/mi-golf/UltimaRondaHero'
import { TusTarjetas } from './TusTarjetas'
import type { TarjetaQueAnoto } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { getUltimaRondaReciente, type RondaConScores } from '@/lib/mi-golf/ultima-ronda'
import { HeroActiva, HeroProximo, HeroVacio, Acciones } from './CompetenciaHero'
import { agruparEnEventos, type EventoDeLaLista } from '@/golf/torneo/eventos-en-lista'
import { nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { rutaDeLaPortadaParaRevisar } from '@/golf/torneo/entrada-del-evento'
import { GOLD, TEXT, TEXT_2, TEXT_3, BORDER_SOFT, BG_SOFT, GREEN } from './competencia-tokens'

type Props = {
  userName: string
  /** Índice oficial del jugador (`indiceVisible`); el Golfers+ se ve solo en /perfil. */
  indice: IndiceVisible
  activeRonda: RondaLibre | null
  /** Las tarjetas en curso que anota (`fetchTarjetasQueAnoto`): van arriba de todo. */
  tarjetas?: readonly TarjetaQueAnoto[]
  activeRondaSummary: (PosicionEnLaRonda & { scoreParcial: number | null }) | null
  torneoInminente: PlayingTournament | null
  playingInTournaments: PlayingTournament[]
  organizingTournaments: OrganizingTournament[]
  /** Los eventos de dos formatos del usuario (`fetchEventosDelOrganizador`): sus torneos van juntos en «Organizando». */
  eventosOrganizando?: readonly EventoDeLaLista[]
  recentFinishedTournaments: FinishedTournament[]
  finishedRondas: RondaConScores[]
  /** Mejor ronda del mes por bucket de hoyos (`mejoresDelMes`). */
  mejoresDelMes: MejorDelMes[]
  comunidad: ComunidadMensaje
  fechaHoy: string
}

export function CompetenciaTab(props: Props) {
  const {
    userName,
    indice,
    activeRonda,
    activeRondaSummary,
    tarjetas = [],
    torneoInminente,
    playingInTournaments,
    organizingTournaments,
    eventosOrganizando = [],
    recentFinishedTournaments,
    finishedRondas,
    mejoresDelMes,
    comunidad,
    fechaHoy,
  } = props

  return (
    <main style={{ padding: '24px 24px 32px', maxWidth: '640px', margin: '0 auto' }}>
      {/* GREETING */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '20px' }}>
        <div style={{ fontFamily: 'var(--font-playfair)', fontSize: '22px', color: TEXT, fontWeight: 600 }}>
          Hola, {userName}
        </div>
        {indice.estado === 'con-indice' ? (
          <div style={{ fontSize: '13px', color: TEXT_2, fontWeight: 500 }}>
            {ROTULO_INDICE}{' '}
            <span className="num" style={{ fontWeight: 700, color: GOLD, marginLeft: '4px', fontSize: '16px' }}>
              {indice.texto}
            </span>
          </div>
        ) : (
          <Link
            href={RUTA_EDITAR_INDICE}
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '13px', fontWeight: 600, color: GOLD, textDecoration: 'none' }}
          >
            {CTA_SIN_INDICE} →
          </Link>
        )}
      </div>

      {/* TUS TARJETAS: las que anota (cruza torneos). Si la ronda activa es una de ellas, no se repite en el hero. */}
      <TusTarjetas tarjetas={tarjetas} />

      {/* HERO CONTEXTUAL (4 estados, prioridad descendente) */}
      {activeRonda && !tarjetas.some((t) => t.rondaId === activeRonda.id) ? (
        <HeroActiva ronda={activeRonda} summary={activeRondaSummary} />
      ) : torneoInminente ? (
        <HeroProximo torneo={torneoInminente} />
      ) : (() => {
        const ultima = getUltimaRondaReciente(finishedRondas, fechaHoy)
        // Con «Tus tarjetas» arriba hay algo en curso: el hero vacío («Sin torneos ni rondas en curso») lo contradiría.
        return ultima ? <UltimaRondaHero ronda={ultima} /> : tarjetas.length > 0 ? null : <HeroVacio />
      })()}

      {/* ACCIONES — jerarquía 80/20 */}
      <Acciones />


      {/* TORNEOS */}
      {(playingInTournaments.length > 0 ||
        organizingTournaments.length > 0 ||
        recentFinishedTournaments.length > 0) && (
        <Torneos
          playing={playingInTournaments}
          organizing={organizingTournaments}
          eventos={eventosOrganizando}
          finished={recentFinishedTournaments}
        />
      )}

      {/* RONDAS */}
      {finishedRondas.length > 0 && <Rondas rondas={finishedRondas} mejoresDelMes={mejoresDelMes} fechaHoy={fechaHoy} />}

      {/* COMUNIDAD */}
      {comunidad && <Comunidad comunidad={comunidad} />}
    </main>
  )
}

function Torneos({
  playing,
  organizing,
  eventos,
  finished,
}: {
  playing: PlayingTournament[]
  organizing: OrganizingTournament[]
  eventos: readonly EventoDeLaLista[]
  finished: FinishedTournament[]
}) {
  return (
    <div style={{ marginBottom: '28px' }}>
      <SectionLabel label="Torneos" linkText="Ver todos →" linkHref="/organizador" />

      {playing.length > 0 && (
        <SubGroup
          icon={<Flag size={14} />}
          label="Jugando en"
          accent={GOLD}
          accentBorder
        >
          {playing.map((t) => (
            <TorneoRowPlaying key={t.id} t={t} />
          ))}
        </SubGroup>
      )}
      {organizing.length > 0 && (
        <SubGroup
          icon={<Trophy size={14} />}
          label="Organizando"
          accent={TEXT_2}
          accentBorder
        >
          {agruparEnEventos(organizing, eventos).map((i) =>
            i.tipo === 'evento' ? (
              <EventoRowOrganizing key={i.evento.id} evento={i.evento} torneos={i.torneos} />
            ) : (
              <TorneoRowOrganizing key={i.torneo.id} t={i.torneo} />
            ),
          )}
        </SubGroup>
      )}
      {finished.length > 0 && (
        <SubGroup
          icon={<Check size={14} />}
          label="Finalizados recientes"
          accent={TEXT_3}
        >
          {finished.map((t) => (
            <TorneoRowFinished key={t.id} t={t} />
          ))}
        </SubGroup>
      )}
    </div>
  )
}

function TorneoRowPlaying({ t }: { t: PlayingTournament }) {
  // El estado sale de `estadoDelTorneo` (enrichPlaying): "En curso" solo si lo está de verdad. Por jugar con la
  // fecha ya pasada (dentro de la gracia, sin iniciar): sin chip, nunca "Hoy".
  const chipText =
    t.estado === 'en_curso'
      ? 'En curso'
      : t.diasRestantes === 0
      ? 'Hoy'
      : t.diasRestantes === 1
      ? 'Mañana'
      : t.diasRestantes > 1
      ? `En ${t.diasRestantes} días`
      : null

  return (
    <Link
      href={`/torneo/${t.slug}`}
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        gap: '12px',
        padding: '11px 0',
        borderBottom: `1px solid ${BORDER_SOFT}`,
        textDecoration: 'none',
        color: TEXT,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t.name}
        </div>
        <div style={{ fontSize: '11px', color: TEXT_2, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          {chipText && <Chip variant="upcoming">{chipText}</Chip>}
          <span>{t.courses?.nombre}</span>
        </div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: '11px', color: TEXT_2, fontWeight: 500 }}>Inscrito</div>
        {t.horaSalida && <div style={{ fontSize: '11px', color: TEXT, fontWeight: 600, marginTop: '2px' }}>Salida {t.horaSalida}</div>}
      </div>
    </Link>
  )
}

function TorneoRowOrganizing({ t }: { t: OrganizingTournament }) {
  const isLive = t.estado === 'en_curso'
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto auto',
        gap: '12px',
        padding: '11px 0',
        borderBottom: `1px solid ${BORDER_SOFT}`,
        alignItems: 'center',
      }}
    >
      <Link
        href={`/torneo/${t.slug}`}
        style={{
          minWidth: 0,
          textDecoration: 'none',
          color: TEXT,
        }}
      >
        <div style={{ fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t.name}
        </div>
        <div style={{ fontSize: '11px', color: TEXT_2, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          {isLive
            ? <Chip variant="live">En curso</Chip>
            : t.estado === 'vencido'
              ? <Chip variant="finished">{t.etiqueta}</Chip>
              : <Chip variant="upcoming">Abierto</Chip>}
          <span>{t.courses?.nombre}</span>
        </div>
      </Link>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: '11px', color: TEXT_2, fontWeight: 500, fontFamily: '"DM Mono", monospace' }}>{t.inscritos} {t.inscritos === 1 ? 'jugador' : 'jugadores'}</div>
        {t.hoyoActual != null && (
          <div style={{ fontSize: '11px', color: TEXT, fontWeight: 600, marginTop: '2px', fontFamily: '"DM Mono", monospace' }}>Hoyo {t.hoyoActual}/18</div>
        )}
      </div>
      <TournamentCardMenu slug={t.slug} isActive={isLive} />
    </div>
  )
}

/**
 * Un evento de dos formatos que organiza: una fila con su nombre y sus torneos, a la portada (ahí están «Panel de
 * Ryder» y «Panel de Padre-Hijo» y el link que se comparte). «En curso» si alguno de sus torneos lo está; «Fecha
 * vencida» si todos quedaron sin iniciar con la fecha pasada (el organizador tiene que iniciarlos o borrarlos).
 */
export function EventoRowOrganizing({ evento, torneos }: { evento: EventoDeLaLista; torneos: readonly OrganizingTournament[] }) {
  const enCurso = torneos.some((t) => t.estado === 'en_curso')
  const vencido = torneos.length > 0 && torneos.every((t) => t.estado === 'vencido')
  return (
    <Link
      href={rutaDeLaPortadaParaRevisar(evento.slug)}
      data-testid="mi-golf-evento"
      style={{
        display: 'block',
        padding: '11px 0',
        minHeight: '44px',
        borderBottom: `1px solid ${BORDER_SOFT}`,
        textDecoration: 'none',
        color: TEXT,
      }}
    >
      <div style={{ fontSize: '14px', fontWeight: 600, overflowWrap: 'anywhere' }}>{evento.nombre}</div>
      <div style={{ fontSize: '11px', color: TEXT_2, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
        {enCurso
          ? <Chip variant="live">En curso</Chip>
          : vencido
            ? <Chip variant="finished">{torneos[0].etiqueta}</Chip>
            : <Chip variant="upcoming">Evento</Chip>}
        <span>{torneos.map((t) => nombreEnElEvento(t.name, evento.nombre)).join(' · ')}</span>
      </div>
    </Link>
  )
}

function TorneoRowFinished({
  t,
}: {
  t: FinishedTournament
}) {
  return (
    <Link
      href={`/torneo/${t.slug}`}
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        gap: '12px',
        padding: '11px 0',
        borderBottom: `1px solid ${BORDER_SOFT}`,
        textDecoration: 'none',
        color: TEXT,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t.name}
        </div>
        <div style={{ fontSize: '11px', color: TEXT_2, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Chip variant="finished">Finalizado</Chip>
          <span>{t.courses?.nombre}</span>
        </div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        {t.posicionFinal && (
          <>
            <div style={{ fontFamily: 'var(--font-dm-mono)', fontSize: '16px', fontWeight: 700, color: GOLD }}>
              {t.posicionFinal}
            </div>
            {t.totalJugadores && (
              <div style={{ fontSize: '11px', color: TEXT_3, fontWeight: 600, marginTop: '2px', fontFamily: '"DM Mono", monospace' }}>
                de {t.totalJugadores}
              </div>
            )}
          </>
        )}
      </div>
    </Link>
  )
}

function Chip({ variant, children }: { variant: 'live' | 'upcoming' | 'finished'; children: React.ReactNode }) {
  const styles: Record<string, React.CSSProperties> = {
    live: { background: 'var(--status-open-bg)', color: 'var(--status-open-fg)' },
    upcoming: { background: 'var(--status-draft-bg)', color: 'var(--status-draft-fg)' },
    finished: { background: 'var(--surface-soft)', color: TEXT_2 },
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: '10px',
        whiteSpace: 'nowrap',
        flexShrink: 0,
        fontSize: '10px',
        fontFamily: 'var(--font-dm-mono)', textTransform: 'uppercase',
        letterSpacing: '0.06em',
        fontWeight: 700,
        ...styles[variant],
      }}
    >
      {children}
    </span>
  )
}

function Rondas({
  rondas,
  mejoresDelMes,
  fechaHoy,
}: {
  rondas: RondaConScores[]
  mejoresDelMes: MejorDelMes[]
  fechaHoy: string
}) {
  return (
    <div style={{ marginBottom: '24px' }}>
      <SectionLabel label="Últimas rondas" linkText="Ver todas →" linkHref="/perfil/historial" />
      {rondas.slice(0, 3).map((r) => {
        const mejor = r.historicoId ? mejoresDelMes.find((m) => m.roundId === r.historicoId) : undefined
        const fechaContextual = formatFechaContextual(r.fecha, fechaHoy)

        return (
          <Link
            key={r.id}
            href={`/ronda-libre/${r.codigo}`}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto',
              gap: '12px',
              padding: '11px 0',
              borderBottom: `1px solid ${BORDER_SOFT}`,
              textDecoration: 'none',
              color: TEXT,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '14px', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {r.course_name}
              </div>
              <div style={{ fontSize: '13px', color: TEXT_3, marginTop: '3px' }}>{fechaContextual}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              {r.total_gross != null && (
                <>
                  <div style={{ fontFamily: 'var(--font-dm-mono)', fontSize: '16px', fontWeight: 700, color: TEXT }}>
                    {r.total_gross}
                  </div>
                  {r.vsPar != null && (
                    <div style={{ fontSize: '13px', color: TEXT_2, fontWeight: 500, marginTop: '2px', fontFamily: 'var(--font-dm-mono)' }}>
                      {textoVsPar(r.vsPar)}
                    </div>
                  )}
                  {mejor && (
                    <div style={{ fontSize: '13px', color: GREEN, fontWeight: 700, marginTop: '2px' }}>↑ Tu mejor del mes · {mejor.bucket} hoyos</div>
                  )}
                </>
              )}
            </div>
          </Link>
        )
      })}
    </div>
  )
}

function formatFechaContextual(fecha: string | null, hoy: string): string {
  if (!fecha) return ''
  const d = fechaDeCalendario(fecha)
  const h = fechaDeCalendario(hoy)
  const diffDays = Math.round((h.getTime() - d.getTime()) / 86400000)
  if (diffDays === 0) return 'Hoy'
  if (diffDays === 1) return 'Ayer'
  if (diffDays < 7) {
    const dia = d.toLocaleDateString('es-CL', { weekday: 'long', timeZone: 'America/Santiago' })
    return dia.charAt(0).toUpperCase() + dia.slice(1)
  }
  if (diffDays < 14) {
    const dia = d.toLocaleDateString('es-CL', { weekday: 'long', timeZone: 'America/Santiago' })
    return `${dia.charAt(0).toUpperCase() + dia.slice(1)} pasado`
  }
  return `Hace ${diffDays} días`
}

function Comunidad({ comunidad }: { comunidad: NonNullable<ComunidadMensaje> }) {
  return (
    <Link
      href={comunidad.href}
      style={{
        marginTop: '20px',
        padding: '10px 14px',
        background: BG_SOFT,
        borderRadius: '10px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        textDecoration: 'none',
        color: TEXT,
      }}
    >
      <div style={{ fontSize: '12px' }} dangerouslySetInnerHTML={{ __html: comunidad.texto }} />
      <div style={{ fontSize: '14px', color: GOLD, fontWeight: 700 }}>→</div>
    </Link>
  )
}

function SectionLabel({ label, linkText, linkHref }: { label: string; linkText: string; linkHref: string }) {
  return (
    <div
      style={{
        fontSize: '10px',
        fontFamily: 'var(--font-dm-mono)', textTransform: 'uppercase',
        letterSpacing: '0.1em',
        color: TEXT_3,
        fontWeight: 700,
        marginBottom: '12px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
      }}
    >
      <span>{label}</span>
      <Link href={linkHref} style={{ fontSize: '11px', color: GOLD, textTransform: 'none', letterSpacing: 0, fontWeight: 600, textDecoration: 'none' }}>
        {linkText}
      </Link>
    </div>
  )
}

function SubGroup({
  icon,
  label,
  accent,
  accentBorder,
  children,
}: {
  icon: React.ReactNode
  label: string
  accent: string
  accentBorder?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        marginBottom: '20px',
        paddingLeft: accentBorder ? '12px' : '0',
        borderLeft: accentBorder ? `2px solid ${accent}` : 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '11px',
          fontFamily: 'var(--font-dm-mono)',
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          color: accent,
          fontWeight: 700,
          marginBottom: '8px',
        }}
      >
        {icon}
        <span>{label}</span>
      </div>
      <div>{children}</div>
    </div>
  )
}
