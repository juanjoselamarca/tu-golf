// CTAs del visor en la ficha del torneo: anotar su tarjeta, «Ver en vivo» (torneo en juego o cerrado), aviso de
// inscrito sin grupo e inscribirse (con invitar por WhatsApp). Extraído de page.tsx (regla "el que toca, ordena", 1-dic-2026).

import Link from 'next/link'
import { SITE_URL } from '@/lib/site-url'
import { verEnVivoDeLaFicha } from '@/golf/torneo/entrada-del-evento'

export function TournamentVisorCtas({ scoreHref, avisoSinGrupo, esOrganizador, canJoin, slug, tournamentName, status }: {
  scoreHref: string | null
  /** `tournaments.status`: decide «Ver en vivo» (`verEnVivoDeLaFicha`). */
  status: string | null
  avisoSinGrupo: boolean
  esOrganizador: boolean
  canJoin: boolean
  slug: string
  tournamentName: string
}) {
  const verEnVivo = verEnVivoDeLaFicha({ slug, status })
  // Para quien no anota, «Ver en vivo» es LA acción (dorado); debajo de «Anotar mi score», secundaria (contorno).
  const enVivoPrincipal = !scoreHref
  return (
    <>
      {/* ── CTA del jugador inscrito: anotar su tarjeta ── */}
      {scoreHref && (
        <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
          <Link
            href={scoreHref}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              background: 'var(--brand-on-bg)',
              color: 'var(--on-brand-on-bg)',
              fontWeight: 700,
              fontSize: '16px',
              padding: '14px 24px',
              borderRadius: '12px',
              textDecoration: 'none',
              letterSpacing: '-0.01em',
              minHeight: '48px',
            }}
          >
            Anotar mi score →
          </Link>
        </div>
      )}

      {/* ── «Ver en vivo»: torneo en juego o cerrado ── */}
      {verEnVivo && (
        <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
          <Link
            href={verEnVivo.href}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: '48px',
              padding: '12px 24px', borderRadius: '12px', textDecoration: 'none', fontWeight: 700, fontSize: '16px',
              letterSpacing: '-0.01em',
              ...(enVivoPrincipal
                ? { background: 'var(--brand-on-bg)', color: 'var(--on-brand-on-bg)' }
                : { background: 'transparent', color: 'var(--text)', border: '1px solid var(--border-md)' }),
            }}
          >
            {verEnVivo.etiqueta} →
          </Link>
        </div>
      )}

      {/* ── Inscrito sin grupo: no tiene dónde anotar y se le dice por qué ── */}
      {avisoSinGrupo && (
        <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
          <p
            role="status"
            style={{
              margin: 0,
              padding: '14px 16px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-md)',
              borderLeft: '3px solid var(--brand-on-bg)',
              borderRadius: '12px',
              color: 'var(--text)',
              fontSize: '15px',
              lineHeight: 1.45,
            }}
          >
            {esOrganizador
              ? 'Aún no estás en un grupo. Asígnate uno desde el panel del torneo.'
              : 'Aún no estás en un grupo. Avísale al organizador para que te asigne uno.'}
          </p>
        </div>
      )}

      {/* ── CTA "Unirme" + invitar por WhatsApp ── */}
      {canJoin && (
        <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '16px 16px 0' }}>
          <Link
            href={`/torneo/${slug}/unirse`}
            style={{
              display: 'block',
              width: '100%',
              background: 'var(--brand-on-bg)',
              color: 'var(--on-brand-on-bg)',
              fontWeight: 700,
              fontSize: '16px',
              padding: '14px 24px',
              borderRadius: '12px',
              textDecoration: 'none',
              textAlign: 'center',
              letterSpacing: '-0.01em',
              minHeight: '48px',
            }}
          >
            Inscribirme en este torneo
          </Link>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Te invito al torneo ${tournamentName} en Golfers+. Inscr\u00edbete ac\u00e1: ${SITE_URL}/torneo/${slug}/unirse`)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              marginTop: '8px',
              fontSize: '14px',
              color: 'var(--text-3)',
              fontWeight: 500,
              textDecoration: 'none',
              padding: '8px',
              minHeight: '44px',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.019-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
            Invitar amigos por WhatsApp
          </a>
        </div>
      )}
    </>
  )
}
