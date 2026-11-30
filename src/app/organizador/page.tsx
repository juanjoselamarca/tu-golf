// src/app/organizador/page.tsx
//
// "Mis Torneos" — lista de torneos del organizador.
// Punto de entrada desde el Navbar. Server component con auth obligatorio.

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Trophy, Plus, Calendar, Users, Flag } from 'lucide-react'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { FORMATS } from '@/golf/formats'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { fetchBorradoresDelOrganizador, fetchTorneosDelOrganizador, type TorneoDelOrganizador } from '@/lib/data/tournaments/lista-organizador'
import { loginUrl } from '@/lib/auth/login-url'
import { formatDate } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Mis Torneos — Golfers+',
}

export const dynamic = 'force-dynamic'

// ─── Types ───

type TournamentRow = TorneoDelOrganizador

// ─── Helpers ───

// Fecha corta canónica (DESIGN.md §8): "1 sep 2026", igual que el resto de la app.
function fechaCorta(iso: string | null): string {
  return iso ? formatDate(iso, 'short') || 'Sin fecha' : 'Sin fecha'
}

// ─── Page ───

export default async function OrganizadorPage() {
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl('/organizador'))

  const [tournaments, drafts] = await Promise.all([
    fetchTorneosDelOrganizador(supabase, user.id),
    fetchBorradoresDelOrganizador(supabase, user.id),
  ])
  const sinNada = tournaments.length === 0 && drafts.length === 0

  return (
    <div
      className="min-h-screen"
      style={{ background: 'var(--bg-surface)', paddingBottom: 'calc(100px + env(safe-area-inset-bottom, 0px))' }}
    >
      <div className="mx-auto max-w-[640px] px-4 pt-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <h1
            className="whitespace-nowrap text-2xl font-semibold leading-tight min-[360px]:text-[28px]"
            style={{ fontFamily: 'var(--font-playfair)', color: 'var(--text)' }}
          >
            Mis Torneos
          </h1>
          {/* DESIGN.md §5: un solo CTA dorado por vista. Sin torneos, el del estado vacío es el único. */}
          {!sinNada && (
            <Link
              href="/organizador/nuevo"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-bg-deep transition-opacity hover:opacity-90 min-[360px]:px-5"
              style={{ background: 'var(--brand)' }}
            >
              <Plus size={16} strokeWidth={2.5} />
              Crear torneo
            </Link>
          )}
        </div>

        {/* Contenido */}
        {sinNada ? (
          <EmptyState />
        ) : (
          <div className="flex flex-col gap-3">
            {tournaments.map((t) => (
              <TournamentCard key={t.id} tournament={t} />
            ))}

            {drafts.length > 0 && tournaments.length > 0 && (
              <p
                className="mt-3 mb-1 text-[13px] font-semibold"
                style={{ color: 'var(--text-2)' }}
              >
                Borradores sin publicar
              </p>
            )}

            {drafts.map((d) => (
              <DraftCard
                key={d.id}
                id={d.id as string}
                name={(d.name as string | null) ?? null}
                updatedAt={d.updated_at as string}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Components ───

function TournamentCard({ tournament: t }: { tournament: TournamentRow }) {
  const { label, bg, fg } = badgeDelTorneo(t, new Date(), 'organizer')
  const formatName = FORMATS[t.format]?.name ?? t.format

  return (
    <Link
      href={`/organizador/${t.slug}/jugadores`}
      className="block rounded-2xl border"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="flex flex-col gap-2.5 p-4">
        {/* Nombre + badge */}
        <div className="flex items-start justify-between gap-3">
          <span
            className="text-base font-semibold leading-snug"
            style={{ color: 'var(--text)' }}
          >
            {t.name}
          </span>
          <span
            className="shrink-0 rounded-lg px-2.5 py-0.5 text-[13px] font-semibold"
            style={{ background: bg, color: fg }}
          >
            {label}
          </span>
        </div>

        {/* Meta */}
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]"
          style={{ color: 'var(--text-2)' }}
        >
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
    </Link>
  )
}

function DraftCard({ id, name, updatedAt }: { id: string; name: string | null; updatedAt: string }) {
  return (
    <Link
      href={`/organizador/nuevo?draft=${id}`}
      className="flex items-center justify-between gap-3 rounded-2xl border border-dashed p-4"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border)',
      }}
    >
      <span
        className="min-w-0 flex-1 truncate text-base font-medium"
        style={{ color: 'var(--text)' }}
      >
        {name || 'Borrador sin nombre'}
      </span>
      <span className="num shrink-0 text-[13px]" style={{ color: 'var(--text-2)' }}>
        {fechaCorta(updatedAt)}
      </span>
    </Link>
  )
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center px-5 py-16 text-center">
      {/* DESIGN.md §13: ícono de línea sin cuadrado teñido detrás; §4: Playfair solo en el h1. */}
      <Trophy size={32} strokeWidth={1.75} className="mb-4" style={{ color: 'var(--text-2)' }} aria-hidden="true" />
      <h2
        className="mb-2 text-lg font-semibold"
        style={{ color: 'var(--text)' }}
      >
        Sin torneos todavía
      </h2>
      <p
        className="mb-6 max-w-[280px] text-sm leading-relaxed"
        style={{ color: 'var(--text-2)' }}
      >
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
