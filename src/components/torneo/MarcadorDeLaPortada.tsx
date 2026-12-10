// Marcador de la copa en la tarjeta de la portada del evento (variante B, Juanjo 10-dic): dos bloques de color, Junior
// azul y Senior naranja (`TIRA_DE_COPA`: los mismos en claro y oscuro), con los puntos ya ganados; debajo, el titular de prod
// cuando dice algo propio y «N puntos por jugar · gana con N». Decidida: la franja de la copa con el titular arriba.
// Lo que dice lo arma `lineasDelMarcadorDeLaPortada` (puro, con tests). La misma pieza en la portada y en el panel.

import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { EQUIPO_DE_COPA, TEXTO_SOBRE_LADO, TIRA_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { lineasDelMarcadorDeLaPortada } from '@/lib/torneo/marcador-de-la-portada'

/** Alto de cada tira (8 + 36 + 8). */
export const ALTO_TIRA_DE_LA_PORTADA_PX = 52
const GAP_PX = 8
const LINEA_PX = 20
/** Alto del marcador en juego (tiras + titular + puntos por jugar): el hueco de carga lo reserva (sin salto). */
export const ALTO_DEL_MARCADOR_DE_LA_PORTADA_PX = ALTO_TIRA_DE_LA_PORTADA_PX + GAP_PX + LINEA_PX + 4 + LINEA_PX

/** La copa de la franja decidida: SVG dorado (sin emoji, feedback_no_emoji_infantil). */
function CopaDorada({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ display: 'block', flex: 'none' }}>
      <path d="M18 13 H9 V19 C9 26 13 30 19 30" fill="none" stroke="#8A6A16" strokeWidth="3" strokeLinecap="round" />
      <path d="M46 13 H55 V19 C55 26 51 30 45 30" fill="none" stroke="#8A6A16" strokeWidth="3" strokeLinecap="round" />
      <path d="M17 7 H47 V22 C47 32 40 39 32 39 C24 39 17 32 17 22 Z" fill="#C4992A" />
      <path d="M22 11 V22 C22 28 25 32 29 34" fill="none" stroke="#E8C766" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M17 7 H47 V10 H17 Z" fill="#8A6A16" />
      <rect x="29" y="39" width="6" height="8" fill="#8A6A16" />
      <path d="M23 47 H41 L43 53 H21 Z" fill="#C4992A" />
      <rect x="18" y="53" width="28" height="5" rx="1" fill="#8A6A16" />
    </svg>
  )
}

export function MarcadorDeLaPortada({ copa, final = false }: { copa: CopaEnVivo; final?: boolean }) {
  const l = lineasDelMarcadorDeLaPortada(copa, { final })
  if (!l || !copa.lados) return null
  const lados = copa.lados
  const tira = (lado: LadoDeCopa) => (
    <div
      role="img"
      aria-label={`${lados[lado].nombre}: ${l.puntos[lado]} puntos`}
      data-testid={`portada-tira-${lado}`}
      style={{
        flex: 1, minWidth: 0, minHeight: `${ALTO_TIRA_DE_LA_PORTADA_PX}px`, background: TIRA_DE_COPA[lado], color: TEXTO_SOBRE_LADO,
        borderRadius: '14px', padding: '8px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
        flexDirection: lado === 'A' ? 'row' : 'row-reverse',
      }}
    >
      <span aria-hidden style={{ fontSize: '15px', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lados[lado].nombre}</span>
      <span aria-hidden className="num" style={{ flexShrink: 0, fontSize: '30px', fontWeight: 700, lineHeight: '36px' }}>{l.puntos[lado]}</span>
    </div>
  )
  const ganador = l.decidida && l.decidida.ganador !== 'empate' ? l.decidida.ganador : null
  return (
    <div role="group" aria-label="Marcador de la copa" style={{ display: 'flex', flexDirection: 'column', gap: `${GAP_PX}px` }}>
      {l.decidida && (
        <p
          data-testid="portada-copa-decidida"
          style={{
            margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', borderRadius: '14px',
            background: ganador ? EQUIPO_DE_COPA[ganador].tinte : 'var(--surface-soft)',
            color: ganador ? EQUIPO_DE_COPA[ganador].texto : 'var(--text)', fontSize: '16px', fontWeight: 700,
          }}
        >
          <CopaDorada />
          {l.decidida.titular}
        </p>
      )}
      <div style={{ display: 'flex', gap: '8px' }}>
        {tira('A')}
        {tira('B')}
      </div>
      {l.titular && (
        <p data-testid="portada-titular-copa" style={{ margin: 0, textAlign: 'center', fontSize: '15px', fontWeight: 600, lineHeight: `${LINEA_PX}px`, color: 'var(--text)' }}>
          {l.titular}
        </p>
      )}
      {l.porJugar && (
        <p data-testid="portada-por-jugar" className="num" style={{ margin: l.titular ? '-4px 0 0' : 0, textAlign: 'center', fontSize: '13px', lineHeight: `${LINEA_PX}px`, color: 'var(--text-2)' }}>
          {l.porJugar}
        </p>
      )}
    </div>
  )
}
