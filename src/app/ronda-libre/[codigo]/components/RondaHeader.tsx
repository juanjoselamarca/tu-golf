// Header oscuro de la vista live — consolida toda la meta-info de la ronda
// (curso, fecha, formato, jugadores, estado) en un solo bloque compacto.
// Eliminó la necesidad del CourseInfoCard separado (fix inbox cd5583d9).

export interface RondaHeaderProps {
  isFinished: boolean
  isEnCurso: boolean
  courseName: string
  fechaDisplay: string
  holes: number
  timeSinceUpdate: string
  /** Label del formato YA resuelto para este visor (quien llama decide: `etiquetaDelFormato`/`formatLabel`). */
  formatoDisplay: string
  /** Quiénes juegan (`participantesDeLaRonda`): null en lo que no se cuenta. */
  participantes: { jugadores: number | null; equipos: number | null }
}

/** «2 equipos · 8 jugadores», «2 equipos» (de club) o «3 jugadores». */
export function textoDeParticipantes(p: { jugadores: number | null; equipos: number | null }): string {
  const partes: string[] = []
  if (p.equipos != null) partes.push(`${p.equipos} equipo${p.equipos !== 1 ? 's' : ''}`)
  if (p.jugadores != null) partes.push(`${p.jugadores} jugador${p.jugadores !== 1 ? 'es' : ''}`)
  return partes.join(' · ')
}

// El header es --bg-deep en ambos temas (superficie brand-locked, DESIGN.md P1): el verde
// "en vivo" va fijo en su variante para fondo oscuro. Con var(--status-live-fg), en modo
// claro salía #15803d sobre navy = 2.98:1.
const LIVE_ON_DEEP = '#4ade80'

export function RondaHeader({
  isFinished, isEnCurso, courseName, fechaDisplay, holes,
  timeSinceUpdate, formatoDisplay, participantes,
}: RondaHeaderProps) {

  return (
    <div style={{ background: 'var(--bg-deep)', borderBottom: '1px solid var(--border)', padding: '16px' }}>
      <div style={{ maxWidth: '640px', margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '20px', color: 'var(--ivory)', margin: 0 }}>
                {isFinished ? 'Resultado final' : 'Marcador en vivo'}
              </h1>
              {isEnCurso ? (
                <span className="live-badge-pulse" style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  background: 'rgba(34,197,94,0.15)',
                  color: LIVE_ON_DEEP,
                  border: '1px solid rgba(34,197,94,0.4)',
                  padding: '3px 10px', borderRadius: '20px', fontSize: '10px', fontWeight: 700,
                  letterSpacing: '0.05em', flexShrink: 0,
                }}>
                  <span className="live-dot" style={{
                    width: '6px', height: '6px', borderRadius: '50%',
                    background: LIVE_ON_DEEP, display: 'inline-block', flexShrink: 0,
                  }} />
                  EN VIVO
                </span>
              ) : (
                <span style={{
                  display: 'inline-flex', alignItems: 'center',
                  background: 'rgba(196,153,42,0.12)',
                  color: 'var(--gold)', // sobre --bg-deep: dorado claro (ver etiqueta de hoyos)
                  border: '1px solid rgba(196,153,42,0.35)',
                  padding: '3px 10px', borderRadius: '20px', fontSize: '10px', fontWeight: 700,
                  letterSpacing: '0.05em', flexShrink: 0,
                }}>
                  FINALIZADA
                </span>
              )}
            </div>

            {/* El header es --bg-deep (oscuro en ambos temas): texto claro siempre.
                Con var(--text) el nombre de la cancha era invisible en modo claro. */}
            <div style={{ fontSize: '14px', color: 'var(--ivory)', fontWeight: 600, marginBottom: '2px' }}>
              {courseName}
            </div>

            <div style={{
              display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap',
              fontSize: '12px', color: 'var(--ivory-muted)', fontFamily: '"DM Mono", monospace',
            }}>
              {/* Cada dato es una pieza que no se parte (nowrap) y el «·» viaja con el dato que SIGUE: si una pieza baja
                  de línea, baja con su separador y ninguna línea termina en «·» huérfano (Fable #1037 v2, a 390px). */}
              <span style={{ whiteSpace: 'nowrap' }}>{fechaDisplay}</span>
              <span style={{ whiteSpace: 'nowrap' }}><span aria-hidden="true" style={{ opacity: 0.4, marginRight: '6px' }}>·</span>{formatoDisplay}</span>
              <span style={{ whiteSpace: 'nowrap' }}><span aria-hidden="true" style={{ opacity: 0.4, marginRight: '6px' }}>·</span>{textoDeParticipantes(participantes)}</span>
              {/* Sin "·" antes del chip: a 390px el chip baja de línea y el punto quedaba huérfano. */}
              <span style={{
                display: 'inline-block',
                padding: '1px 7px',
                background: holes <= 9 ? 'rgba(196,153,42,0.25)' : 'rgba(196,153,42,0.12)',
                // Sobre --bg-deep (oscuro siempre): dorado de marca claro, no el
                // --brand-on-bg de fondos claros (#8A6A16 ≈ 3,9:1 sobre --bg-deep, bajo AA).
                color: 'var(--gold)',
                border: holes <= 9 ? '1px solid rgba(196,153,42,0.6)' : '1px solid rgba(196,153,42,0.3)',
                borderRadius: '999px',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}>{holes}H</span>
            </div>

            {!isFinished && timeSinceUpdate && (
              <div style={{ fontSize: '11px', color: 'var(--ivory-muted)', marginTop: '4px' }}>
                {timeSinceUpdate}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
