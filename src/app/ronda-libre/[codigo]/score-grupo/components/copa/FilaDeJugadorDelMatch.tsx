'use client'

import type { ReactNode } from 'react'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { AvisoSegundoToque, ControlesDeGolpes } from '../ControlesDeGolpes'
import { ChipGanaElHoyo } from '../ChipGanaElHoyo'
import { AvisoFaltanGolpes, HoyoQueNoSeJuega, NumeroVacioDelHoyo } from '../NumeroVacioDelHoyo'
import { anclaDeTarjetaDelHoyo } from '../../hooks/usePasoDeHoyo'
import type { HoyoDadoDeJugador } from '../../hooks/useHoyoDado'
import { AvatarDeEquipo } from './AvatarDeEquipo'

const MONO = 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace'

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
  jugador, golpes, par, golpesQueRecibe, sinValorPorDefecto, noSeJuega, faltaGolpe, pending, hoyoDado, onChange, theme, accion,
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
  onChange: (delta: number) => void
  theme: ScorerTheme
  /** Acción junto al nombre (tarjeta de torneo: «Se retiró»). */
  accion?: ReactNode
}) {
  const dio = hoyoDado?.estado === 'perdio'
  const gano = hoyoDado?.estado === 'gano'
  const sinGolpesQueAnotar = golpes == null && (gano || Boolean(noSeJuega))
  const porReemplazar = Boolean(hoyoDado?.golpesPorReemplazar) && golpes != null
  const puntos = golpesQueRecibe > 0 && (
    <span aria-label={golpesQueRecibe === 1 ? 'Recibe 1 golpe' : `Recibe ${golpesQueRecibe} golpes`} style={{ display: 'inline-flex', gap: '3px', flex: '0 0 auto' }}>
      {Array.from({ length: golpesQueRecibe }, (_, i) => (
        <span key={i} style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--brand-on-bg)' }} />
      ))}
    </span>
  )

  return (
    <div id={anclaDeTarjetaDelHoyo(jugador.id)} style={{ scrollMarginTop: '96px', padding: '12px 0' }}>
      {pending && <AvisoSegundoToque />}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', opacity: dio ? 0.55 : 1 }}>
        <AvatarDeEquipo nombre={jugador.nombre} lado={jugador.lado} theme={theme} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '16px', fontWeight: 600, color: theme.text, overflowWrap: 'anywhere', lineHeight: 1.2 }}>{jugador.nombre}</span>
            {puntos}
            {accion}
          </div>
          {hoyoDado && !dio && (
            <ChipGanaElHoyo
              gano={gano} porConfirmar={Boolean(hoyoDado.porConfirmar)} onTocar={hoyoDado.onTocar} theme={theme}
              colorEquipo={jugador.lado ? EQUIPO_DE_COPA[jugador.lado].relleno : undefined}
            />
          )}
        </div>
        {dio ? (
          <div aria-label="Dio el hoyo" style={{ minWidth: '56px', minHeight: '52px', marginRight: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span aria-hidden="true" style={{ fontFamily: MONO, fontSize: '36px', fontWeight: 700, lineHeight: 1, color: theme.scoreDimmed }}>—</span>
          </div>
        ) : (
          <ControlesDeGolpes
            golpes={golpes} sinGolpesQueAnotar={sinGolpesQueAnotar} resaltado={pending || porReemplazar} pending={pending}
            onChange={onChange} theme={theme} estilo={{ gap: '8px', flex: '0 0 auto' }}
          >
            {golpes == null && (gano || noSeJuega) ? (
              <HoyoQueNoSeJuega theme={theme} sinTexto compacto />
            ) : sinValorPorDefecto && golpes == null ? (
              <NumeroVacioDelHoyo par={par} onTocar={() => onChange(0)} theme={theme} compacto />
            ) : (
              <span style={{
                minWidth: '56px', textAlign: 'center', fontFamily: MONO, fontSize: '42px', fontWeight: 700, lineHeight: 1,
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
