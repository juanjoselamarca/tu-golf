// Tarjetas de «Mis Torneos»: torneo suelto, evento de dos formatos (una tarjeta al panel del evento), borrador y
// estado vacío. Vista pura: la página trae los datos y agrupa con `agruparEnEventos`.

import Link from 'next/link'
import { Trophy, Plus, Calendar, Users, Flag, ChevronRight, Repeat } from 'lucide-react'
import { FORMATS } from '@/golf/formats'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { rutaPanelDelEvento, rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import type { EventoDeLaLista } from '@/golf/torneo/eventos-en-lista'
import type { TorneoDelOrganizador } from '@/lib/data/tournaments/lista-organizador'
import { formatDate } from '@/lib/format'
import { rutaRepetirTorneo } from '@/app/organizador/nuevo/arranque'
import { rutaDelBorrador } from '@/app/organizador/nuevo/evento-del-borrador'

// Fecha corta canónica (DESIGN.md §8): "1 sep 2026", igual que el resto de la app.
function fechaConAnio(iso: string | null): string {
  return iso ? formatDate(iso, 'short') || 'Sin fecha' : 'Sin fecha'
}

// Filas con divisor, no tarjetas (dirección «Programa del club», 17-dic-2026): la lista se lee como un programa.
const fila = { borderColor: 'var(--border-md)' }

/**
 * Nombre, estado y datos de un torneo: lo mismo suelto que dentro de su evento. Dentro de un evento inscribe el comité
 * (`inscribeElComite`): el chip dice «Armando lista», igual que el panel del evento y el del torneo.
 */
function ResumenDelTorneo({ t, nombre, inscribeElComite = false }: { t: TorneoDelOrganizador; nombre: string; inscribeElComite?: boolean }) {
  const { label, fg } = badgeDelTorneo(t, new Date(), 'organizer', 'lista', { inscribeElComite })
  const formatName = FORMATS[t.format]?.name ?? t.format
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-base font-semibold leading-snug" style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>
          {nombre}
        </span>
        {/* El estado como texto: el color vive en el punto. */}
        <span className="inline-flex shrink-0 items-center gap-1.5 text-caption" style={{ color: 'var(--text-2)' }}>
          <span aria-hidden="true" className="inline-block h-[7px] w-[7px] rounded-full" style={{ background: fg }} />
          {label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption" style={{ color: 'var(--text-2)' }}>
        <span className="inline-flex items-center gap-1">
          <Calendar size={13} />
          {fechaConAnio(t.date_start)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Flag size={13} />
          {formatName} · {t.hole_count}h
        </span>
        <span className="inline-flex items-center gap-1">
          <Users size={13} />
          {t.player_count} jugador{t.player_count !== 1 ? 'es' : ''}
        </span>
      </div>
    </div>
  )
}

/** Dos destinos: el panel (la tarjeta) y repetirlo con otra fecha, con sus mismas reglas y cancha. */
export function TournamentCard({ tournament: t }: { tournament: TorneoDelOrganizador }) {
  return (
    <div className="border-b" style={fila}>
      <Link href={rutaPanelDelTorneo(t.slug)} className="block pt-4 pb-1">
        <ResumenDelTorneo t={t} nombre={t.name} />
      </Link>
      {/* Sube sobre el borde de la tarjeta: solo «Repetir» recibe el toque, el resto sigue abriendo el panel. */}
      <div className="pointer-events-none -mt-3 flex justify-end pb-1">
        <Link
          href={rutaRepetirTorneo(t.id)}
          className="pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 px-2 text-sm font-semibold"
          style={{ color: 'var(--brand-on-bg)' }}
          aria-label={`Repetir ${t.name}`}
        >
          <Repeat size={15} aria-hidden="true" />
          Repetir
        </Link>
      </div>
    </div>
  )
}

/**
 * Un evento de dos formatos: UNA tarjeta que lleva a su panel (Juanjo 9-dic), con el nombre y el resumen de cada torneo
 * en el orden de la portada. La portada y cada torneo se abren desde el panel del evento. Sin CTA dorado: el de la vista
 * es «Crear torneo» (DESIGN.md §5).
 */
export function EventoCard({ evento, torneos }: { evento: EventoDeLaLista; torneos: readonly TorneoDelOrganizador[] }) {
  return (
    <Link
      href={rutaPanelDelEvento(evento.slug)}
      className="block border-b"
      style={fila}
      aria-label={`Evento ${evento.nombre}: abrir el panel del evento`}
      data-testid="mis-torneos-evento"
    >
      <div className="flex items-start gap-2 pt-4 pb-1">
        <div className="min-w-0 flex-1">
          <p className="text-caption font-semibold" style={{ color: 'var(--text-2)' }}>
            Evento · {torneos.length === 1 ? '1 torneo' : `${torneos.length} torneos`}
          </p>
          <h2 className="mt-0.5 text-lg font-semibold leading-snug" style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>
            {evento.nombre}
          </h2>
        </div>
        <ChevronRight size={20} aria-hidden="true" style={{ color: 'var(--text-2)', flexShrink: 0, marginTop: 14 }} />
      </div>
      {/* Los torneos del evento van sangrados con un filete a la izquierda: se leen como parte del evento, no como
          filas sueltas de la lista. */}
      <ul className="mb-3 ml-1 border-l pl-4" style={{ borderColor: 'var(--border-md)' }}>
        {torneos.map((t, i) => (
          <li key={t.id} className={`py-3${i > 0 ? ' border-t' : ''}`} style={{ borderColor: 'var(--border)' }}>
            <ResumenDelTorneo t={t} nombre={nombreEnElEvento(t.name, evento.nombre)} inscribeElComite />
          </li>
        ))}
      </ul>
    </Link>
  )
}

export function DraftCard({ id, name, updatedAt }: { id: string; name: string | null; updatedAt: string }) {
  return (
    <Link
      href={rutaDelBorrador(id, null)}
      className="flex min-h-[56px] items-center justify-between gap-3 border-b py-4"
      style={fila}
    >
      <span className="min-w-0 flex-1 truncate text-base font-medium" style={{ color: 'var(--text)' }}>
        {name || 'Borrador sin nombre'}
      </span>
      <span className="num shrink-0 text-caption" style={{ color: 'var(--text-2)' }}>
        {fechaConAnio(updatedAt)}
      </span>
    </Link>
  )
}

export function EmptyState() {
  return (
    <div className="flex flex-col items-center px-5 py-16 text-center">
      {/* DESIGN.md §13: ícono de línea sin cuadrado teñido detrás; §4: Playfair solo en el h1. */}
      <Trophy size={32} strokeWidth={1.75} className="mb-4" style={{ color: 'var(--text-2)' }} aria-hidden="true" />
      <h2 className="mb-2 text-lg font-semibold" style={{ color: 'var(--text)' }}>
        Sin torneos todavía
      </h2>
      <p className="mb-6 max-w-[280px] text-sm leading-relaxed" style={{ color: 'var(--text-2)' }}>
        Crea tu primer torneo y comparte el link de inscripción con tus jugadores.
      </p>
      <Link
        href="/organizador/nuevo"
        className="inline-flex items-center gap-1.5 rounded-xl px-7 py-3 text-base font-semibold text-bg-deep transition-opacity hover:opacity-90"
        style={{ background: 'var(--brand)' }}
      >
        <Plus size={16} strokeWidth={2.5} />
        Crear torneo
      </Link>
    </div>
  )
}
