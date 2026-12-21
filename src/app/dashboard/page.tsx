// src/app/dashboard/page.tsx
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { createClient } from '@/utils/supabase/server'
import { getPageUser } from '@/lib/auth/getPageUser'
import { redirect } from 'next/navigation'
import { PostLoginRedirect } from '@/components/PostLoginRedirect'
import { MiGolfTabs } from '@/components/mi-golf/MiGolfTabs'
import { ResumenSection } from '@/components/mi-golf/resumen/ResumenSection'
import { ResumenSkeleton } from '@/components/mi-golf/resumen/ResumenSkeleton'
import { RondasSection } from '@/components/mi-golf/rondas/RondasSection'
import { RondasSkeleton } from '@/components/mi-golf/rondas/RondasSkeleton'
import { TorneosSection } from '@/components/mi-golf/torneos/TorneosSection'
import { TorneosSkeleton } from '@/components/mi-golf/torneos/TorneosSkeleton'
import { PARAM_PESTANA, pestanaDeParam } from '@/lib/mi-golf/pestanas'
import { isNewUser } from '@/lib/data/dashboard'
import { OnboardingWizard } from './components/OnboardingWizard'
import { PageTracker } from '@/components/PageTracker'

export const metadata: Metadata = {
  title: 'Inicio — Golfers+',
}

export const dynamic = 'force-dynamic'

/**
 * Mi Golf: Resumen · Rondas · Torneos (`?tab=`). El shell (barra de tabs) pinta apenas resuelve el auth; cada tab es
 * una sección server que streamea independiente dentro de su <Suspense>. Antes
 * la página esperaba 9 queries antes de pintar nada (primera carga MUY lenta).
 * Las tres leen una sola vez `cargarMiGolf` (`src/lib/data/mi-golf.ts`, con `cache`) y arman su view-model
 * (`src/lib/mi-golf/view-models.ts`): sin supabase.from directo en la page.
 *
 * Onboarding: si el usuario no tiene rondas (nuevo), muestra un wizard de 3
 * pasos para recoger handicap, club habitual, y enviarle a scorear su primera
 * ronda. El check es server-side (2 head-only count queries).
 */
export default async function DashboardPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient()
  const user = await getPageUser(supabase)
  if (!user) redirect('/login')

  const userName = user.user_metadata?.name || user.email?.split('@')[0] || 'Golfista'

  // Lightweight server check — shows onboarding wizard for brand new users
  const showOnboarding = await isNewUser(supabase, user.id)

  if (showOnboarding) {
    return (
      <div style={{ background: 'var(--bg)', flex: '1 0 auto', display: 'flex', flexDirection: 'column' }}>
        <PostLoginRedirect />
        <OnboardingWizard userId={user.id} userName={userName} />
      </div>
    )
  }

  return (
    <div style={{ background: 'var(--bg)', flex: '1 0 auto' }}>
      <PageTracker page="/dashboard" />
      <PostLoginRedirect />

      <MiGolfTabs
        inicial={pestanaDeParam((await props.searchParams)[PARAM_PESTANA])}
        resumen={
          <Suspense fallback={<ResumenSkeleton />}>
            <ResumenSection />
          </Suspense>
        }
        rondas={
          <Suspense fallback={<RondasSkeleton />}>
            <RondasSection />
          </Suspense>
        }
        torneos={
          <Suspense fallback={<TorneosSkeleton />}>
            <TorneosSection />
          </Suspense>
        }
      />
    </div>
  )
}
