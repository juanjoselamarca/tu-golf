import type { SupabaseClient } from '@supabase/supabase-js'

/** Una visita a una página. Es el evento más frecuente por lejos: quien lista eventos para mirar, lo saca. */
export const EVENTO_VISITA = 'page_view'

export async function trackEvent(
  supabase: SupabaseClient,
  userId: string | null,
  eventType: string,
  eventData: Record<string, unknown> = {}
) {
  try {
    const isMobile = typeof window !== 'undefined'
      ? window.innerWidth < 768 : false
    await supabase.from('analytics_events').insert({
      user_id: userId,
      event_type: eventType,
      event_data: eventData,
      device_type: isMobile ? 'mobile' : 'desktop',
    })
  } catch (e) {
    console.warn('[Analytics]', e)
  }
}

/**
 * Track page view — fire-and-forget, no bloquea render.
 * Llama desde useEffect en cada pantalla clave.
 */
export function trackPageView(
  supabase: SupabaseClient,
  userId: string | null,
  page: string,
  extra: Record<string, unknown> = {}
) {
  trackEvent(supabase, userId, EVENTO_VISITA, { page, ...extra })
}
