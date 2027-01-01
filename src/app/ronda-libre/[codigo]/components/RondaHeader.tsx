// Header oscuro de la vista live — consolida toda la meta-info de la ronda
// (curso, fecha, formato, jugadores, estado) en un solo bloque compacto.
// Eliminó la necesidad del CourseInfoCard separado (fix inbox cd5583d9).

import type { ReactNode } from 'react'
import { FotoDeLaRonda } from './FotoDeLaRonda'

export interface RondaHeaderProps {
  codigo: string
  isFinished: boolean
  /** La ronda sigue abierta en la base: con `?finished=true` (cerré mi tarjeta) los demás pueden seguir jugando. */
  isEnCurso: boolean
  /** El nombre oficial del club (`nombreDeLaCanchaDeLaRonda`). */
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

/** Un dato de la fila de metadatos con su «·» delante (ver la fila en `RondaHeader`: el de la pieza que abre línea se recorta). */
function PiezaDeMetadatos({ children }: { children: ReactNode }) {
  return (
    <span style={{ position: 'relative', paddingLeft: '14px', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center' }}>
      <span aria-hidden="true" style={{
        position: 'absolute', left: 0, width: '14px', top: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.4,
      }}>·</span>
      {children}
    </span>
  )
}

export function RondaHeader({
  codigo, isFinished, isEnCurso, courseName, fechaDisplay, holes,
  timeSinceUpdate, formatoDisplay, participantes,
}: RondaHeaderProps) {
  return (
    <>
      <FotoDeLaRonda codigo={codigo} />
      <div style={{ background: 'var(--bg-deep)', borderBottom: '1px solid var(--border)', padding: '16px' }}>
        <div style={{ maxWidth: '640px', margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '24px', color: 'var(--ivory)', margin: 0 }}>
                  {isEnCurso ? 'Marcador en vivo' : 'Resultado final'}
                </h1>
                {isEnCurso && (
                  <span className="live-badge-pulse" style={{
                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                    background: 'rgba(34,197,94,0.15)',
                    color: LIVE_ON_DEEP,
                    border: '1px solid rgba(34,197,94,0.4)',
                    padding: '3px 10px', borderRadius: '20px', fontSize: '13px', fontWeight: 600,
                    letterSpacing: '0.04em', flexShrink: 0,
                  }}>
                    <span className="live-dot" style={{
                      width: '6px', height: '6px', borderRadius: '50%',
                      background: LIVE_ON_DEEP, display: 'inline-block', flexShrink: 0,
                    }} />
                    En vivo
                  </span>
                )}
              </div>

              {/* El header es --bg-deep (oscuro en ambos temas): texto claro siempre.
                  Con var(--text) el nombre de la cancha era invisible en modo claro. */}
              <div style={{ fontSize: '14px', color: 'var(--ivory)', fontWeight: 600, marginBottom: '2px' }}>
                {courseName}
              </div>

              {/* Metadatos: cada dato es una PIEZA que no se parte y lleva su «·» delante, en el aire (absolute) dentro de su
                  sangría de 14px. La fila corre 14px a la izquierda y el contenedor recorta (overflow hidden): la pieza que
                  abre cada línea pierde su punto y su texto queda alineado con el título. Ninguna línea empieza ni termina
                  en «·» (Fable #1037 v2-v3, a 390px). */}
              <div style={{ overflow: 'hidden' }}>
                <div className="num" style={{
                  display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 0', marginLeft: '-14px',
                  fontSize: '13px', color: 'var(--ivory-muted)',
                }}>
                  <PiezaDeMetadatos>{fechaDisplay}</PiezaDeMetadatos>
                  <PiezaDeMetadatos>{formatoDisplay}</PiezaDeMetadatos>
                  <PiezaDeMetadatos>{textoDeParticipantes(participantes)}</PiezaDeMetadatos>
                  <PiezaDeMetadatos>{holes} hoyos</PiezaDeMetadatos>
                </div>
              </div>

              {!isFinished && timeSinceUpdate && (
                <div style={{ fontSize: '13px', color: 'var(--ivory-muted)', marginTop: '4px' }}>
                  {timeSinceUpdate}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
