// Tarjetas de «Mis Torneos»: torneo suelto, evento de dos formatos (sus torneos juntos + la portada), borrador y
// estado vacío. Vista pura: la página trae los datos y agrupa con `agruparEnEventos`.

import Link from 'next/link'
import { Trophy, Plus, Calendar, Users, Flag, ChevronRight } from 'lucide-react'
import { FORMATS } from '@/golf/formats'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { rutaDeLaPortadaParaRevisar, rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import type { EventoDeLaLista } from '@/golf/torneo/eventos-en-lista'
import type { TorneoDelOrganizador } from '@/lib/data/tournaments/lista-organizador'
import { formatDate } from '@/lib/format'
import { rutaDelBorrador } from '@/app/organizador/nuevo/evento-del-borrador'

// Fecha corta canónica (DESIGN.md §8): "1 sep 2026", igual que el resto de la app.
function fechaCorta(iso: string | null): string {
  return iso ? formatDate(iso, 'short') || 'Sin fecha' : 'Sin fecha'
}

const tarjeta = { background: 'var(--bg-surface)', borderColor: 'var(--border)' }

/** Nombre, estado y datos de un torneo: lo mismo suelto que dentro de su evento. */
function ResumenDelTorneo({ t, nombre }: { t: TorneoDelOrganizador; nombre: string }) {
  const { label, bg, fg } = badgeDelTorneo(t, new Date(), 'organizer')
  const formatName = FORMATS[t.format]?.name ?? t.format
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-base font-semibold leading-snug" style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>
          {nombre}
        </span>
        <span className="shrink-0 rounded-lg px-2.5 py-0.5 text-[13px] font-semibold" style={{ background: bg, color: fg }}>
          {label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]" style={{ color: 'var(--text-2)' }}>
        <span className="inline-flex items-center gap-1">
          <Calendar size={13} />
          {fechaCorta(t.date_start)}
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

export function TournamentCard({ tournament: t }: { tournament: TorneoDelOrganizador }) {
  return (
    <Link href={rutaPanelDelTorneo(t.slug)} className="block rounded-2xl border p-4" style={tarjeta}>
      <ResumenDelTorneo t={t} nombre={t.name} />
    </Link>
  )
}

/**
 * Un evento de dos formatos: su nombre, cada torneo al panel (en el orden de la portada) y la portada, que es el link
 * que se comparte. Sin CTA dorado: el de la vista es «Crear torneo» (DESIGN.md §5).
 */
export function EventoCard({ evento, torneos }: { evento: EventoDeLaLista; torneos: readonly TorneoDelOrganizador[] }) {
  return (
    <section
      className="rounded-2xl border"
      style={tarjeta}
      aria-label={`Evento ${evento.nombre}`}
      data-testid="mis-torneos-evento"
    >
      <div className="px-4 pt-4 pb-1">
        <p className="text-[13px] font-semibold" style={{ color: 'var(--text-2)' }}>
          Evento · {torneos.length === 1 ? '1 torneo' : `${torneos.length} torneos`}
        </p>
        <h2 className="mt-0.5 text-lg font-semibold leading-snug" style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>
          {evento.nombre}
        </h2>
      </div>
      <ul>
        {torneos.map((t) => (
          <li key={t.id} className="border-b" style={{ borderColor: 'var(--border)' }}>
            <Link href={rutaPanelDelTorneo(t.slug)} className="flex min-h-[44px] items-center gap-2 px-4 py-3.5">
              <ResumenDelTorneo t={t} nombre={nombreEnElEvento(t.name, evento.nombre)} />
              <ChevronRight size={18} aria-hidden="true" style={{ color: 'var(--text-2)', flexShrink: 0 }} />
            </Link>
          </li>
        ))}
      </ul>
      <div className="p-3">
        <Link
          href={rutaDeLaPortadaParaRevisar(evento.slug)}
          className="flex min-h-[44px] items-center justify-center rounded-xl border text-base font-semibold"
          style={{ borderColor: 'var(--border-md)', color: 'var(--text)' }}
        >
          Ver portada del evento
        </Link>
      </div>
    </section>
  )
}

export function DraftCard({ id, name, updatedAt }: { id: string; name: string | null; updatedAt: string }) {
  return (
    <Link
      href={rutaDelBorrador(id, null)}
      className="flex items-center justify-between gap-3 rounded-2xl border border-dashed p-4"
      style={tarjeta}
    >
      <span className="min-w-0 flex-1 truncate text-base font-medium" style={{ color: 'var(--text)' }}>
        {name || 'Borrador sin nombre'}
      </span>
      <span className="num shrink-0 text-[13px]" style={{ color: 'var(--text-2)' }}>
        {fechaCorta(updatedAt)}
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
