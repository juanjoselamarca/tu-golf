'use client'

import type { ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { ANCHO_BOTON_FILA, DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { AvisoSegundoToque, ControlesDeGolpes } from './ControlesDeGolpes'
import { ANCHO_NUMERO_COMPACTO } from './MarcasDelNumeroDelHoyo'

/** Un golpe de ventaja en el hoyo junto al nombre: el mismo punto dorado (texto AA) que la fila del match de la copa. */
export function PuntosDeGolpeDelNombre({ ventaja }: { ventaja: number }) {
  if (ventaja <= 0) return null
  return (
    <span data-testid="golpes-recibidos-genericos" role="img" aria-label={ventaja === 1 ? 'Recibe 1 golpe' : `Recibe ${ventaja} golpes`}
      style={{ display: 'inline-flex', gap: '3px', flex: '0 0 auto' }}>
      {Array.from({ length: ventaja }, (_, i) => (
        <span key={i} style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: 'var(--brand-on-bg)' }} />
      ))}
    </span>
  )
}

/** Ancho del «·» entre dos partes del detalle (el aire a cada lado incluido). */
const ANCHO_SEPARADOR_PX = 16

/**
 * La línea de detalle bajo el nombre: las partes separadas por «·». Un «·» nunca queda solo al final ni al inicio de una
 * línea (Fable 10-dic P1: «· 1 fuera» al bajar). Cada parte lleva su «·» delante, pegado (nowrap), y el bloque se corre
 * a la izquierda lo que mide un «·» dentro de una caja que recorta: el «·» de la parte que abre cada línea cae fuera de
 * la caja y no se ve. Las partes nunca se parten por dentro.
 */
export function unirDetalle(partes: readonly ReactNode[]): ReactNode {
  if (partes.length === 0) return null
  return (
    // `detalle-de-la-fila` (globals.css): mide su ancho para que un `RotuloAbreviable` pase a su forma corta.
    <span data-testid="detalle-unido" className="detalle-de-la-fila" style={{ display: 'block', flexBasis: '100%', overflow: 'hidden' }}>
      <span style={{ display: 'flex', flexWrap: 'wrap', marginLeft: `-${ANCHO_SEPARADOR_PX}px` }}>
        {partes.map((p, i) => (
          <span key={i} style={{ whiteSpace: 'nowrap' }}>
            <span aria-hidden="true" data-testid="separador-del-detalle" style={{ display: 'inline-block', width: `${ANCHO_SEPARADOR_PX}px`, textAlign: 'center' }}>·</span>
            {p}
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * Un rótulo del detalle que en una columna angosta (360 px con la tecla X del skins: «Gross +12 · 1 fuera» no cabe en
 * una línea y la tarjeta crecía 17 px, Fable 10-dic P1) se esconde a la vista, o pasa a `corto` si se da uno (nunca
 * una sigla inventada: «G» no es jerga de golf). El dato no se pierde: el lector de pantalla sigue leyendo la forma
 * larga. El corte lo hace `globals.css` (`.detalle-de-la-fila`, por el ancho de la columna en em, sin JS); sin
 * container queries se ve la forma larga y la línea baja entera, sin «·» huérfano.
 */
export function RotuloAbreviable({ largo, corto }: { largo: string; corto?: string }) {
  return (
    <>
      <span className="rotulo-largo">{largo}{' '}</span>
      {corto ? <span className="rotulo-corto" aria-hidden="true" title={largo}>{corto}{' '}</span> : null}
    </>
  )
}

/**
 * Una fila de anotación (inbox 10-dic: cuatro jugadores sin scroll): a la izquierda quién es (nombre, hasta dos líneas,
 * con sus puntos de golpe) y una línea de detalle (HCP, cómo va en la vuelta); a la derecha − [golpes] +, como la fila
 * del match de la copa (`FilaDeJugadorDelMatch`), con lo del hoyo bajo el número (`NumeroDeLaFila`); en la esquina,
 * su acción (el «⋯» del retiro), lejos del nombre. La usan la tarjeta de cada jugador (`PlayerScoreCard`) y cada
 * jugador del Best Ball (`BestBallTeamCard`).
 *
 * La línea de detalle guarda su alto aunque esté vacía: el primer toque no empuja las filas de abajo bajo el dedo.
 */
export function FilaDeAnotacion({
  nombre, golpesQueRecibe, detalle, debajo, numero, golpes, sinGolpesQueAnotar, resaltado, pending, onChange,
  despues, anchoBoton = ANCHO_BOTON_FILA, accion, dio = false, theme,
}: {
  nombre: string
  /** Golpes de ventaja en el hoyo: un punto por golpe (0 = ninguno). */
  golpesQueRecibe: number
  /** Bajo el nombre: HCP y cómo va en la vuelta (neto, puntos o gross). */
  detalle?: ReactNode
  /** Bajo la identidad (match de 2: «Gana el hoyo»). */
  debajo?: ReactNode
  /** Lo que va entre − y + (el número, la X, «—»). */
  numero: ReactNode
  golpes: number | undefined
  sinGolpesQueAnotar: boolean
  resaltado: boolean
  pending: boolean
  onChange: (delta: number) => void
  /** Tecla extra a la derecha del + (Skins: la X). */
  despues?: ReactNode
  anchoBoton?: string
  accion?: ReactNode
  /** Dio el hoyo (match de 2): la fila se apaga y no lleva − / +. */
  dio?: boolean
  theme: ScorerTheme
}) {
  return (
    <>
      {pending && <AvisoSegundoToque />}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ flex: 1, minWidth: 0, opacity: dio ? 0.55 : 1 }}>
          {/* Nombre y puntos de golpe, hermanos en una fila (como `FilaDeJugadorDelMatch`): el nombre, hasta dos líneas
              (lo que distingue a dos hermanos va al final y «…» en la 1ª lo escondería), es lo único que se recorta; los
              puntos nunca entran al bloque recortado (Fable 10-dic P1: «Subercaseaux-Errázuriz» se los comía). El nombre
              llena la columna: un nombre en dos líneas no se encoge a su línea más larga, así que los puntos van siempre
              al borde de la columna, alineados en las cuatro filas (si no, unos irían junto al nombre y otros al borde). */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
            <span data-testid="nombre-de-la-fila" style={{
              flex: '1 1 auto', minWidth: 0, fontSize: '16px', fontWeight: 600, color: theme.text, lineHeight: 1.25, overflow: 'hidden',
              display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflowWrap: 'anywhere',
            }}>
              {nombre}
            </span>
            {golpesQueRecibe > 0 && (
              // Centrados con la 1ª línea del nombre (20 px de alto, puntos de 8 px).
              <span style={{ flex: '0 0 auto', display: 'flex', marginTop: '6px' }}><PuntosDeGolpeDelNombre ventaja={golpesQueRecibe} /></span>
            )}
          </div>
          <div className="num" style={{ minHeight: '17px', marginTop: '2px', fontSize: '13px', lineHeight: 1.3, color: theme.textMuted, display: 'flex', flexWrap: 'wrap', columnGap: '6px' }}>
            {detalle}
          </div>
          {debajo}
        </div>
        {dio ? (
          <div role="img" aria-label="Dio el hoyo" style={{ minWidth: ANCHO_NUMERO_COMPACTO, minHeight: DENSIDAD_SCORER.altoBoton, marginRight: `calc(${anchoBoton} + 4px)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span aria-hidden="true" className="num" style={{ fontSize: '36px', fontWeight: 700, lineHeight: 1, color: theme.scoreDimmed }}>—</span>
          </div>
        ) : (
          <ControlesDeGolpes
            golpes={golpes} sinGolpesQueAnotar={sinGolpesQueAnotar} resaltado={resaltado} pending={pending} onChange={onChange}
            theme={theme} estilo={{ gap: '4px', flex: '0 0 auto' }} anchoBoton={anchoBoton} despues={despues}
          >
            {numero}
          </ControlesDeGolpes>
        )}
        {accion && <div style={{ flexShrink: 0, alignSelf: 'flex-start', margin: '-4px -8px 0 0' }}>{accion}</div>}
      </div>
    </>
  )
}

/**
 * El número del hoyo en la fila (40 px, cifras tabulares): anotado en `--text`, sin anotar (el par) apagado. Debajo, lo
 * del hoyo (`bajo`: su neto o sus puntos); con `reservaBajo` esa línea guarda su alto aunque todavía no haya nada.
 */
export function NumeroDeLaFila({ anotado, reemplazable = false, bajo, reservaBajo = false, theme, children }: {
  anotado: boolean
  /** El rival tocó «Gana el hoyo» y falta su 2º toque: estos golpes se reemplazarían (Fable v3, #953). */
  reemplazable?: boolean
  bajo?: ReactNode
  reservaBajo?: boolean
  theme: ScorerTheme
  children: ReactNode
}) {
  return (
    <span style={{ minWidth: ANCHO_NUMERO_COMPACTO, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
      <span data-testid="numero-de-la-fila" className="num" style={{
        minWidth: ANCHO_NUMERO_COMPACTO, textAlign: 'center', fontSize: '40px', fontWeight: 700, lineHeight: 1,
        color: anotado ? theme.scoreText : theme.scoreDimmed,
        ...(reemplazable ? { background: 'rgba(196,153,42,0.2)', border: '2px solid var(--brand)', borderRadius: '12px', padding: '4px 2px' } : {}),
      }}>
        {children}
      </span>
      {(bajo || reservaBajo) && (
        <span className="num" style={{ minHeight: '17px', fontSize: '13px', lineHeight: 1.3, whiteSpace: 'nowrap', color: theme.textMuted }}>
          {bajo}
        </span>
      )}
    </span>
  )
}
