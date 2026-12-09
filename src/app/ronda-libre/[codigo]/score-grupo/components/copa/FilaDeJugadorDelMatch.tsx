'use client'

import type { ReactNode } from 'react'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { AvisoSegundoToque, ControlesDeGolpes } from '../ControlesDeGolpes'
import { ChipGanaElHoyo } from '../ChipGanaElHoyo'
import { ANCHO_NUMERO_COMPACTO, AvisoFaltanGolpes, HoyoQueNoSeJuega, NumeroVacioDelHoyo } from '../NumeroVacioDelHoyo'
import { anclaDeTarjetaDelHoyo } from '../../hooks/usePasoDeHoyo'
import type { HoyoDadoDeJugador } from '../../hooks/useHoyoDado'
import { AvatarDeEquipo } from './AvatarDeEquipo'
import { LEYENDA_DEL_PUNTO_DE_GOLPE } from '../../../components/PuntoDeGolpe'

const MONO = 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace'
/** − y + de la fila: 52 px desde 390 px de ancho, 48 px en 360 (nunca bajo 44: uso con guante). */
const ANCHO_BOTON = 'clamp(44px, 13.4vw, 52px)'

/** Un golpe de ventaja en el hoyo: el punto dorado junto al nombre (y en su leyenda, el mismo). */
function PuntoDeGolpe() {
  return <span style={{ display: 'inline-block', flex: '0 0 auto', width: '8px', height: '8px', borderRadius: '50%', background: 'var(--brand-on-bg)' }} />
}

/**
 * Qué es el punto dorado junto al nombre (revisión UX LB Open A4: sin leyenda no se sabía). Va una vez al pie del panel,
 * solo en un hoyo donde alguna fila lleva el punto (`algunoRecibeGolpeEnElHoyo`): en un hoyo sin golpe no explica algo
 * que no está. Va después de las tarjetas: aparecer o no, no mueve los − / +.
 */
export function LeyendaDeGolpes({ theme }: { theme: ScorerTheme }) {
  return (
    <p data-testid="leyenda-de-golpes" style={{ margin: '4px 4px 0', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', lineHeight: 1.35, color: theme.textMuted }}>
      <span aria-hidden="true" style={{ display: 'inline-flex' }}><PuntoDeGolpe /></span>
      {LEYENDA_DEL_PUNTO_DE_GOLPE}
    </p>
  )
}

/**
 * Un jugador del match en el anotador de la copa (pantalla 9): anillo de su equipo, nombre, un punto dorado por cada
 * golpe que recibe en el hoyo, «Gana el hoyo» y − [golpes] +. Sin totales, sin HCP y sin chip de neto: en un match lo
 * único que importa es el hoyo y cómo va el match (lo dice la cabecera de su tarjeta).
 *
 * Mismos estados que la tarjeta de cada jugador (`PlayerScoreCard`): sin anotar = «—» que anota par al tocarlo
 * (tarjeta de torneo, LB-16); hoyo que el match ya no juega; ganó el hoyo dado (sin golpes); dio el hoyo (la fila se
 * apaga y no lleva − / +); segundo toque pendiente; faltan sus golpes para avanzar.
 */
export function FilaDeJugadorDelMatch({
  jugador, golpes, par, golpesQueRecibe, sinValorPorDefecto, noSeJuega, faltaGolpe, pending, hoyoDado, ganoConGolpes = false, onChange, theme, accion, bloqueada = false,
}: {
  jugador: { id: string; nombre: string; lado: LadoDeCopa | null }
  /** Golpes anotados en el hoyo (undefined = sin anotar). */
  golpes: number | undefined
  par: number
  /** Golpes de ventaja en el hoyo según el motor del match (`strokesEnHoyo`): un punto por golpe. */
  golpesQueRecibe: number
  sinValorPorDefecto?: boolean
  noSeJuega?: boolean
  faltaGolpe?: boolean
  pending: boolean
  hoyoDado?: Pick<HoyoDadoDeJugador, 'estado' | 'onTocar'> & { porConfirmar?: boolean; golpesPorReemplazar?: boolean }
  /** Ganó el hoyo en pantalla con sus golpes (`ganadorDelHoyoConGolpes`): su píldora dice «✓ Ganó». */
  ganoConGolpes?: boolean
  onChange: (delta: number) => void
  theme: ScorerTheme
  /** Acción junto al nombre (tarjeta de torneo: «Se retiró»). */
  accion?: ReactNode
  /**
   * Tarjeta congelada (`congelada`: repintando desde el servidor, finalizando, cambiando quién anota): el motor descarta
   * los toques, así que − / +, el «—» y «Gana el hoyo» se ven y quedan deshabilitados (no parecen botones muertos).
   */
  bloqueada?: boolean
}) {
  const dio = hoyoDado?.estado === 'perdio'
  const gano = hoyoDado?.estado === 'gano'
  const sinGolpesQueAnotar = golpes == null && (gano || Boolean(noSeJuega))
  const porReemplazar = Boolean(hoyoDado?.golpesPorReemplazar) && golpes != null
  const puntos = golpesQueRecibe > 0 && (
    <span role="img" aria-label={golpesQueRecibe === 1 ? 'Recibe 1 golpe' : `Recibe ${golpesQueRecibe} golpes`} style={{ display: 'inline-flex', gap: '3px', flex: '0 0 auto' }}>
      {Array.from({ length: golpesQueRecibe }, (_, i) => (
        <PuntoDeGolpe key={i} />
      ))}
    </span>
  )

  return (
    <div id={anclaDeTarjetaDelHoyo(jugador.id)} style={{ scrollMarginTop: '96px', padding: '12px 0' }}>
      {pending && <AvisoSegundoToque />}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: dio ? 0.55 : 1 }}>
        <AvatarDeEquipo nombre={jugador.nombre} lado={jugador.lado} theme={theme} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {/* Una línea: un nombre largo se corta con «…», nunca letra a letra. */}
            <span style={{ fontSize: '16px', fontWeight: 600, color: theme.text, lineHeight: 1.2, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{jugador.nombre}</span>
            {puntos}
            {/* El «⋯» del retiro, al extremo de la línea del nombre: debajo, junto a la píldora, no cabía y tapaba
                «Gana el hoyo». Subido 10 px (arriba hay 12 de padding sin nada tocable) para que su área de 44 px no
                baje sobre la píldora, y corrido sobre el hueco hacia el «−» para quitarle menos ancho al nombre
                (revisión Fable 09-dic, P2-B/P2-C). */}
            {accion && <span style={{ marginLeft: 'auto', marginRight: '-8px', flexShrink: 0, position: 'relative', top: '-10px' }}>{accion}</span>}
          </div>
          {hoyoDado && (
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: '6px' }}>
              {/* Quien dio el hoyo no la ve, pero guarda su alto: la tarjeta no salta bajo el dedo (Fable #1000 P2-2). */}
              {hoyoDado && (
                <ChipGanaElHoyo
                  gano={gano} ganoConGolpes={ganoConGolpes} porConfirmar={Boolean(hoyoDado.porConfirmar)} onTocar={hoyoDado.onTocar} theme={theme} disabled={bloqueada} oculto={dio}
                  colorEquipo={jugador.lado ? EQUIPO_DE_COPA[jugador.lado].relleno : undefined}
                  colorTexto={jugador.lado ? EQUIPO_DE_COPA[jugador.lado].texto : undefined}
                />
              )}
            </div>
          )}
        </div>
        {dio ? (
          <div role="img" aria-label="Dio el hoyo" style={{ minWidth: ANCHO_NUMERO_COMPACTO, minHeight: '52px', marginRight: `calc(${ANCHO_BOTON} + 4px)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span aria-hidden="true" style={{ fontFamily: MONO, fontSize: '36px', fontWeight: 700, lineHeight: 1, color: theme.scoreDimmed }}>—</span>
          </div>
        ) : (
          <ControlesDeGolpes
            golpes={golpes} sinGolpesQueAnotar={sinGolpesQueAnotar} resaltado={pending || porReemplazar} pending={pending}
            onChange={onChange} theme={theme} estilo={{ gap: '4px', flex: '0 0 auto' }} anchoBoton={ANCHO_BOTON} bloqueada={bloqueada}
          >
            {golpes == null && (gano || noSeJuega) ? (
              <HoyoQueNoSeJuega theme={theme} sinTexto compacto />
            ) : sinValorPorDefecto && golpes == null ? (
              <NumeroVacioDelHoyo par={par} onTocar={() => onChange(0)} theme={theme} compacto disabled={bloqueada} />
            ) : (
              <span style={{
                minWidth: ANCHO_NUMERO_COMPACTO, textAlign: 'center', fontFamily: MONO, fontSize: '42px', fontWeight: 700, lineHeight: 1,
                fontVariantNumeric: 'tabular-nums', color: golpes != null ? theme.scoreText : theme.scoreDimmed,
                ...(porReemplazar ? { background: 'rgba(196,153,42,0.2)', border: '2px solid var(--brand)', borderRadius: '12px', padding: '4px 2px' } : {}),
              }}>
                {golpes ?? par}
              </span>
            )}
          </ControlesDeGolpes>
        )}
      </div>
      {faltaGolpe && <AvisoFaltanGolpes />}
    </div>
  )
}
