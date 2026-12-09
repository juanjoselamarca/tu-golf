'use client'

// Quién lidera un torneo de equipos en juego (el Padre-Hijo del LB Open), en su tarjeta de la portada del evento: «Lidera
// P1 Lamarca −3». Sin esto la tarjeta solo decía EN VIVO. Sale de la MISMA tabla del en vivo (el `/live` público, ya
// ordenada por el motor con countback; `liderDeEquipos`): nunca un cálculo aparte que pueda contradecirla.

import { useEnVivoDeLaPortada } from '@/hooks/useEnVivoDeLaPortada'
import { liderDeEquipos, type LiderDeEquipos } from '@/app/torneo/[slug]/en-vivo/posiciones-en-vivo'
import { formatVsPar, vsParColor, vsParColorDelEvento } from '@/app/torneo/[slug]/en-vivo/formats/golf-format'

/** «Lidera P1 Lamarca», «Empatan P1 Lamarca y P2 Ross», «Empatan 3 en el primer lugar» (sin el score). */
export function quienLidera(lider: LiderDeEquipos): string {
  const [uno, dos] = lider.nombres
  if (lider.nombres.length === 1) return `Lidera ${uno}`
  if (lider.nombres.length === 2) return `Empatan ${uno} y ${dos}`
  return `Empatan ${lider.nombres.length} en el primer lugar`
}

export function LiderDelTorneoEnVivo({ slug }: { slug: string }) {
  const { data } = useEnVivoDeLaPortada(slug)
  const modo = data?.tournament?.modoReal
  const lider = data && modo ? liderDeEquipos(data.teams ?? [], modo) : null
  if (!lider) return null
  // El color del score, el mismo de la tabla del evento (`TeamLeaderboard` con `delEvento`).
  const color = modo === 'neto' ? vsParColorDelEvento(lider.vsPar) : vsParColor(lider.vsPar)
  return (
    <span
      data-testid="portada-lider"
      style={{ display: 'flex', alignItems: 'baseline', gap: '8px', fontSize: '15px', lineHeight: 1.35, color: 'var(--text)' }}
    >
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{quienLidera(lider)}</span>
      <span className="num" style={{ flexShrink: 0, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color }}>{formatVsPar(lider.vsPar)}</span>
    </span>
  )
}
