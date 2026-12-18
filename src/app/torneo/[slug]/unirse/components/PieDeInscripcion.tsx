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
 * El error de la inscripción va DENTRO del pie, sobre el botón: fuera, el pie fijo lo taparía.
 */
export function PieDeInscripcion({ profile, inscribing, error, onInscribirse }: {
  profile: JoinInfoProfile | null
  inscribing: boolean
  error?: string | null
  onInscribirse: () => void
}) {
  return (
    <div style={PIE} data-testid="pie-inscripcion">
      {error && <div role="alert" style={ERROR_EN_EL_PIE}>{error}</div>}
      {profile && <NotaDelInscrito profile={profile} />}
      <Button type="button" variant="commit" size="lg" fullWidth onClick={onInscribirse} disabled={inscribing || !profile}>
        {inscribing ? 'Inscribiendo...' : 'Inscribirme'}
      </Button>
    </div>
  )
}

const ERROR_EN_EL_PIE: CSSProperties = {
  background: 'var(--status-closed-bg)', borderRadius: 12, padding: '12px 14px', marginBottom: 10,
  color: 'var(--status-closed-fg)', fontSize: 14, lineHeight: 1.4,
}

const NOTA: CSSProperties = { margin: '0 0 10px', fontSize: 15, lineHeight: 1.4, color: 'var(--text-2)', textAlign: 'center' }

/**
 * Pegado encima de la barra de abajo si la hay (`--bottom-nav-height`, 0 sin barra). Con barra, 24 px más de pie: el
 * botón «Jugar» sobresale de la barra y no puede tapar «Inscribirme». Sin barra, el área segura del teléfono.
 */
const PIE: CSSProperties = {
  position: 'sticky', bottom: 'var(--bottom-nav-height, 0px)', zIndex: 1, margin: 'auto -20px 0',
  padding: '14px 20px max(calc(14px + min(24px, var(--bottom-nav-height, 0px))), calc(14px + env(safe-area-inset-bottom, 0px) - var(--bottom-nav-height, 0px)))',
  background: 'var(--bg-surface)', borderTop: '1px solid var(--border)',
}
