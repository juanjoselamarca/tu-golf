import type { CSSProperties } from 'react'
import { Button } from '@/components/ui/Button'
import { formatearIndice } from '@/golf/handicap-index-range'
import type { JoinInfoProfile } from '@/lib/data/tournaments/joinFlow'

/** Con quién se inscribe: el nombre y el índice del perfil (lo que antes decía la tarjeta «Tu perfil»). */
export function NotaDelInscrito({ profile }: { profile: JoinInfoProfile }) {
  return (
    <p style={NOTA} data-testid="nota-del-inscrito">
      Te inscribes como <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{profile.name}</strong>
      {' · '}
      {profile.indice != null ? (
        <span>Índice: {formatearIndice(Number(profile.indice))}</span>
      ) : (
        <span>Sin índice registrado</span>
      )}
    </p>
  )
}

/**
 * El pie fijo de la invitación (pantalla 5): la nota y «Inscribirme» siempre a mano del pulgar, aunque la tabla sea
 * larga. La lógica no cambia: el mismo `handleInscribirse`, deshabilitado mientras inscribe o sin perfil.
 */
export function PieDeInscripcion({ profile, inscribing, onInscribirse }: {
  profile: JoinInfoProfile | null
  inscribing: boolean
  onInscribirse: () => void
}) {
  return (
    <div style={PIE} data-testid="pie-inscripcion">
      {profile && <NotaDelInscrito profile={profile} />}
      <Button type="button" variant="commit" size="lg" fullWidth onClick={onInscribirse} disabled={inscribing || !profile}>
        {inscribing ? 'Inscribiendo...' : 'Inscribirme'}
      </Button>
    </div>
  )
}

const NOTA: CSSProperties = { margin: '0 0 10px', fontSize: 15, lineHeight: 1.4, color: 'var(--text-2)', textAlign: 'center' }

const PIE: CSSProperties = {
  position: 'sticky', bottom: 0, zIndex: 1, margin: '0 -20px', padding: '14px 20px calc(14px + env(safe-area-inset-bottom))',
  background: 'var(--bg-surface)', borderTop: '1px solid var(--border)',
}
