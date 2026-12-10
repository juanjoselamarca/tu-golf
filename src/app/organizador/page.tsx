// src/app/organizador/page.tsx
//
// "Mis Torneos" — lista de torneos del organizador.
// Punto de entrada desde el Navbar. Server component con auth obligatorio. Tarjetas en ./components/TarjetasMisTorneos.

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Plus } from 'lucide-react'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { agruparEnEventos } from '@/golf/torneo/eventos-en-lista'
import { fetchBorradoresDelOrganizador, fetchTorneosDelOrganizador } from '@/lib/data/tournaments/lista-organizador'
import { fetchEventosDelOrganizador } from '@/lib/data/torneos-dos-formatos'
import { loginUrl } from '@/lib/auth/login-url'
import { DraftCard, EmptyState, EventoCard, TournamentCard } from './components/TarjetasMisTorneos'

export const metadata: Metadata = {
  title: 'Mis Torneos — Golfers+',
}

export const dynamic = 'force-dynamic'

// ─── Page ───

export default async function OrganizadorPage() {
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect(loginUrl('/organizador'))

  const [tournaments, drafts, eventos] = await Promise.all([
    fetchTorneosDelOrganizador(supabase, user.id),
    fetchBorradoresDelOrganizador(supabase, user.id),
    fetchEventosDelOrganizador(supabase, user.id),
  ])
  // Los torneos de un evento de dos formatos van juntos en su tarjeta (Juanjo 5-dic): un evento, no dos sueltos.
  const items = agruparEnEventos(tournaments, eventos)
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
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-[color:var(--on-brand-on-bg)] transition hover:brightness-95 min-[360px]:px-5"
              style={{ background: 'var(--brand-on-bg)' }}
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
            {items.map((i) =>
              i.tipo === 'evento' ? (
                <EventoCard key={i.evento.id} evento={i.evento} torneos={i.torneos} />
              ) : (
                <TournamentCard key={i.torneo.id} tournament={i.torneo} />
              ),
            )}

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
