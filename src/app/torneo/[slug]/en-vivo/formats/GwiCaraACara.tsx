'use client'

// GWI «cara a cara» de la copa (diseño cerrado 10-dic, ESPEC.md §2): el % de ganar la copa de cada equipo en su
// color, el empate al centro. El favorito con su panel marcado (.12 y borde interior); el otro, apenas teñido (.05).
// Cuando una jugada lo mueve: las cifras corren 1,1 s, el panel del que sube destella en una capa encima (sin borrar
// su fondo), su número late una vez y quedan las flechas ▲/▼ del último movimiento. Una corrección: cifras que
// saltan, flechas igual. El cálculo es de `gwiDeLaCopaEnVivo` (src/golf/stats/gwi-copa).

import type { GwiDeLaCopa } from '@/golf/stats/gwi-copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { flechaDelGwi, sentidoDelCambio } from '@/lib/en-vivo/transiciones'
import { CifraQueCorre } from '@/components/en-vivo/CifraQueCorre'
import { useCifraQueCorre } from '@/hooks/en-vivo/useCifraQueCorre'
import { puntosDeCopa } from './copa-texto'

/** «1 punto por jugar», «4 puntos por jugar», «1½ puntos por jugar». */
export function textoDePuntosPorJugar(puntos: number): string {
  return `${puntosDeCopa(puntos)} ${puntos === 1 ? 'punto' : 'puntos'} por jugar`
}

type PropsDelGwi = {
  gwi: GwiDeLaCopa
  /** GWI de la foto anterior (flechas y de dónde corren las cifras); null al abrir. */
  anterior: GwiDeLaCopa | null
  lados: Record<LadoDeCopa, LadoDeLaCopa>
  version: number
  /** Esta actualización se anima con una jugada: cifras que corren, destello y latido. */
  corre: boolean
}

/** El panel de un equipo. La cifra corre aquí, ARRIBA del span del latido: ese span se remonta en cada versión
 *  (para que el latido parta de nuevo) y un hook adentro nacería con la versión nueva y nunca correría. */
function PanelDelGwi({ lado, gwi, anterior, lados, version, corre }: PropsDelGwi & { lado: LadoDeCopa }) {
  const e = EQUIPO_DE_COPA[lado]
  const valor = gwi[lado]
  const previo = anterior ? anterior[lado] : null
  const mostrado = useCifraQueCorre(valor, { desde: previo, animar: corre, version })
  const otro = gwi[lado === 'A' ? 'B' : 'A']
  const favorito = valor > otro
  const sube = corre && previo != null && valor > previo
  const flecha = flechaDelGwi(sentidoDelCambio(previo, valor))
  const izquierda = lado === 'A'
  const cifra = (
    <span
      key={`c-${version}`}
      data-testid={`gwi-cifra-${lado}`}
      className={sube ? (izquierda ? 'ev-latido' : 'ev-latido-der') : undefined}
      style={{ display: 'inline-block', fontSize: '32px', fontWeight: 700, lineHeight: 1, color: e.texto, fontVariantNumeric: 'tabular-nums lining-nums' }}
    >
      {mostrado} %
    </span>
  )
  const marca = flecha && <span style={{ fontSize: '12px', lineHeight: 1, color: flecha.color }}>{flecha.simbolo}</span>
  return (
    <div
      role="img"
      aria-label={`${lados[lado].nombre}: ${valor} % de ganar la copa${flecha ? `, ${flecha.texto}` : ''}`}
      data-testid={`gwi-panel-${lado}`}
      data-favorito={favorito || undefined}
      style={{
        position: 'relative', flex: 1, minWidth: 0, borderRadius: '14px', overflow: 'hidden',
        background: favorito ? e.favorito : e.panel, boxShadow: favorito ? `inset 0 0 0 1.5px ${e.relleno}` : 'none',
      }}
    >
      {sube && <div key={`d-${version}`} aria-hidden data-testid={`gwi-destello-${lado}`} className={izquierda ? 'ev-destello-a' : 'ev-destello-b'} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />}
      <div aria-hidden style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: izquierda ? 'flex-start' : 'flex-end', gap: '6px', padding: '10px 12px' }}>
        <span style={{ maxWidth: '100%', fontSize: '13px', fontWeight: 600, color: e.texto, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lados[lado].nombre}</span>
        {/* 10 px de aire; además el latido (escala 1,12) crece hacia el borde exterior, no hacia la flecha (globals.css). */}
        <span data-testid={`gwi-cifra-y-flecha-${lado}`} style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>{izquierda ? <>{cifra}{marca}</> : <>{marca}{cifra}</>}</span>
      </div>
    </div>
  )
}

export function GwiCaraACara({ gwi, anterior, lados, version, corre }: PropsDelGwi) {
  return (
    <div role="group" aria-label="GWI: % de ganar la copa" data-testid="gwi-de-la-copa" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
        <span style={{ fontSize: '13px', fontWeight: 600 }}>GWI · % de ganar la copa</span>
        <span className="num" data-testid="gwi-puntos-por-jugar" style={{ fontSize: '12px', color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{textoDePuntosPorJugar(gwi.puntosPorJugar)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: '6px' }}>
        <PanelDelGwi lado="A" gwi={gwi} anterior={anterior} lados={lados} version={version} corre={corre} />
        <div role="img" aria-label={`Empate: ${gwi.empate} %`} style={{ flex: 'none', width: '58px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px' }}>
          <span aria-hidden style={{ fontSize: '12px', color: 'var(--text-2)' }}>Empate</span>
          <CifraQueCorre valor={gwi.empate} desde={anterior?.empate ?? null} animar={corre} version={version} sufijo=" %" style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-2)' }} />
        </div>
        <PanelDelGwi lado="B" gwi={gwi} anterior={anterior} lados={lados} version={version} corre={corre} />
      </div>
    </div>
  )
}
