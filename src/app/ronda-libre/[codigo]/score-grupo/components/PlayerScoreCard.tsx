'use client'

import type { ReactNode } from 'react'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { estaFueraDelHoyo, hoyosConX, type HoyosFuera } from '@/golf/formats/skins/fuera-del-hoyo'
import { GuionSinIndice } from '@/components/GuionSinIndice'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { strokesRecibidosEnHoyo, puntosStablefordHoyo } from '@/golf/core/scoring'
import type { TablaStableford } from '@/golf/core/stableford-score'
import { handicapQueJuega } from '@/golf/core/rules'
import { formatVsPar } from '@/golf/share/vs-par'
import type { TotalesDeTarjeta } from '@/golf/ronda-libre/progreso-de-ronda'
import type { FormatoJuego, HoleData, Jugador, ModoJuego } from '@/types/ronda'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { ANCHO_BOTON_FILA, ANCHO_BOTON_FILA_CON_TECLA_EXTRA, DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { AvisoFaltanGolpes, BORDE_FALTAN_GOLPES, HoyoQueNoSeJuega, ParSinAnotar } from './MarcasDelNumeroDelHoyo'
import { anclaDeTarjetaDelHoyo } from '../hooks/usePasoDeHoyo'
import type { HoyoDadoDeJugador } from '../hooks/useHoyoDado'
import { ChipGanaElHoyo } from './ChipGanaElHoyo'
import { FilaDeAnotacion, NumeroDeLaFila, RotuloAbreviable, unirDetalle } from './FilaDeAnotacion'

interface PlayerScoreCardProps {
  jugador: Jugador
  playerScores: Record<number, number> | undefined
  currentHole: number
  par: number
  holeData: HoleData
  totals: TotalesDeTarjeta
  played: number
  /** HCP que puntúa, el que se muestra (18h) y el de los puntos de golpe. */
  hcp: number
  /** `undefined` = no hay número que mostrar: no tiene índice (`sinIndice`) o no se sabe. */
  displayHcp: number | undefined
  /** Sabemos que no tiene índice: en neto compite solo en gross. */
  sinIndice?: boolean
  dotHcp: number
  /**
   * Golpes que recibe en un hoyo según el scoreboard (`strokesEnHoyo`). En match play son los del MOTOR (diferencia
   * al 100 % con la tabla de SI del match), y con ellos se arman el neto del hoyo y el NETO total: en un match el
   * neto que importa es el del match, no el del CH completo (decisión P2 de A1).
   */
  golpesEnHoyo?: (hoyo: number) => number
  siAllocByHole: Record<number, number>
  ordenHoyos: readonly number[]
  holeDataMap: Record<number, HoleData>
  totalHoles: number
  modoJuego: ModoJuego
  formatoJuego: FormatoJuego
  /** La tabla de puntos de la tarjeta (`tablaStablefordDeLaRonda`): la propia del torneo o la oficial. */
  tablaStableford: TablaStableford
  showNetStableford: boolean
  /** Puntos de golpes recibidos en el hoyo: no con el neto al total (`netoSeAplicaAlTotal`). */
  muestraGolpes: boolean
  onChange: (delta: number) => void
  theme: ScorerTheme
  /** Acción de la tarjeta (el «⋯» del retiro): va en la esquina, lejos del nombre. */
  accion?: ReactNode
  /** Skins: hoyos con X de este jugador. */
  fuera?: HoyosFuera
  /** Skins: la tecla X («Fuera del hoyo»). Sin ella (cualquier otro formato) la tecla no aparece. */
  onFueraDelHoyo?: () => void
  /** Un cierre frenado llevó a este hoyo y al jugador le faltan los golpes (`usePasoDeHoyo.faltaGolpe`). */
  faltaGolpe?: boolean
  /** El match ya se decidió (o el formato lo dice) y este hoyo no se juega (`usePasoDeHoyo.noSeJuega`). */
  noSeJuega?: boolean
  /**
   * Match de 2 (Regla 3.2b, `useHoyoDado`): el chip «Gana el hoyo» bajo el nombre. `gano`: «✓ Ganó» (tocar
   * deshace); `perdio`: dio el hoyo, sin golpes ni − / +; `porConfirmar`: el toque reemplazaría golpes del rival y
   * falta el 2º. Sin esto (otros formatos, match decidido) no hay chip.
   */
  hoyoDado?: Pick<HoyoDadoDeJugador, 'estado' | 'onTocar'> & { porConfirmar?: boolean; golpesPorReemplazar?: boolean }
}

/**
 * Tarjeta de UN jugador en el scorer de grupo (stroke play / stableford / skins / match play): una fila compacta
 * (`FilaDeAnotacion`) para que cuatro jugadores quepan sobre la barra sin scroll (inbox 10-dic).
 * Izquierda: nombre y sus puntos de golpe; debajo, HCP y cómo va (neto, puntos o gross, y las X del skins). Derecha:
 * − [golpes] + con el neto o los puntos del hoyo bajo el número (y la X del skins).
 */
export function PlayerScoreCard({
  jugador: j, playerScores, currentHole, par, holeData, totals, played, hcp, displayHcp, sinIndice = false, dotHcp, golpesEnHoyo,
  siAllocByHole, ordenHoyos, holeDataMap, totalHoles, modoJuego, formatoJuego, tablaStableford, showNetStableford, muestraGolpes, onChange, theme, accion,
  fuera, onFueraDelHoyo, faltaGolpe, noSeJuega, hoyoDado,
}: PlayerScoreCardProps) {
  const playerScore = playerScores?.[currentHole]
  // Sin golpes que anotar en este hoyo: ganado por concesión («—») o el match ya se decidió («No se juega»). − / + no
  // hacen nada útil ahí (un toque daría golpes a un hoyo que no los lleva): deshabilitados.
  const sinGolpesQueAnotar = playerScore == null && !estaFueraDelHoyo(fuera, currentHole)
    && (hoyoDado?.estado === 'gano' || Boolean(noSeJuega))
  // Skins: X en este hoyo. No es un número: se muestra la X y no hay chip, neto ni puntos.
  const conX = estaFueraDelHoyo(fuera, currentHole)
  const cuantasX = hoyosConX(fuera, ordenHoyos).length
  const { gross, vsPar } = totals
  // El rival tocó «Gana el hoyo» y falta su 2º toque: estos golpes son los que se reemplazarían (Fable v3, #953).
  const porReemplazar = Boolean(hoyoDado?.golpesPorReemplazar) && playerScore != null
  const siAllocThisHole = siAllocByHole[currentHole] ?? holeData.stroke_index
  // Timba libre y Skins (`esJuegoConPlata`): ni HCP, ni neto, ni golpes recibidos genéricos. Su neto es otro
  // (diferencia del más bajo) y lo calcula el motor de cada juego; acá solo se anotan golpes (spec, "Para el PR C").
  const esTimba = esJuegoConPlata(formatoJuego)
  const muestraNeto = showNetStableford && !esTimba
  const strokesThisHole = esTimba ? 0 : golpesEnHoyo ? golpesEnHoyo(currentHole) : strokesRecibidosEnHoyo(dotHcp, siAllocThisHole, totalHoles)
  const netScoreThisHole = playerScore != null ? playerScore - strokesThisHole : null
  // Stableford muestra puntos en gross Y en neto; en gross el handicap no entra en juego
  // (`handicapQueJuega`). `showNetStableford` sigue gobernando lo NETO (HCP, net, golpes).
  // Neto individual y sin índice: compite solo en gross, sin neto ni puntos. El match play sigue como está: ya empezó.
  const soloGross = muestraNeto && sinIndice && formatoJuego !== 'match_play'
  const muestraCifraNeta = muestraNeto && !soloGross
  const isStableford = formatoJuego === 'stableford' && !soloGross
  const muestraTotales = muestraCifraNeta || isStableford
  const hcpJuego = handicapQueJuega(modoJuego, hcp)
  const stablefordPts = playerScore != null ? puntosStablefordHoyo(playerScore, par, hcpJuego, siAllocThisHole, totalHoles, tablaStableford) : null

  // Running net/stableford totals
  let runningStableford = 0
  let runningNetVsPar = 0
  if (muestraTotales) {
    for (const h of ordenHoyos) {
      const s = playerScores?.[h]
      if (s != null) {
        const hd = holeDataMap[h]
        if (hd) {
          const si = siAllocByHole[h] ?? hd.stroke_index
          runningStableford += puntosStablefordHoyo(s, hd.par, hcpJuego, si, totalHoles, tablaStableford)
          runningNetVsPar += (s - (golpesEnHoyo ? golpesEnHoyo(h) : strokesRecibidosEnHoyo(hcpJuego, si, totalHoles))) - hd.par
        }
      }
    }
  }

  // `soloGross`: el hándicap de cancha de «índice 0» no es 0 en toda cancha; no le pinta golpes.
  const golpesQueRecibe = modoJuego !== 'gross' && muestraGolpes && !soloGross ? strokesThisHole : 0
  const noSeJuegaElHoyo = playerScore == null && !conX && (hoyoDado?.estado === 'gano' || Boolean(noSeJuega))

  // Lo del hoyo, bajo el número: su neto (los golpes menos los recibidos) o sus puntos stableford. Sin chip
  // «Par / Birdie»: repetía lo que ya dicen el número y el PAR de arriba (DESIGN P6) y no cabía con cuatro jugadores.
  const bajoElNumero = playerScore == null || !muestraTotales ? null : isStableford ? (
    <span style={{ fontWeight: 700, color: 'var(--brand-on-bg)' }}>{stablefordPts} pts</span>
  ) : (
    <span>neto {netScoreThisHole}</span>
  )

  // Bajo el nombre: HCP (si hay neto) y la cifra de la vuelta (puntos, neto o gross), más las X del skins. Siempre con
  // rótulo: «+1» solo no dice si es gross o neto (Fable 10-dic P2), tampoco en un juego con plata (Timba, Skins).
  const partes: ReactNode[] = []
  if (muestraNeto && sinIndice) partes.push(<span key="hcp">HCP <GuionSinIndice enLinea /></span>)
  else if (muestraNeto && displayHcp !== undefined) partes.push(<span key="hcp">HCP {formatearHandicap(displayHcp)}</span>)
  if (played > 0) {
    const total = { fontWeight: 700, color: theme.text } as const
    if (isStableford) {
      partes.push(<span key="tot" style={total}>{runningStableford} pts</span>)
    } else if (muestraCifraNeta) {
      // `formatVsPar`, el mismo de toda la app: el par se escribe «E», nunca «+0».
      partes.push(<span key="tot" style={total}>Neto {formatVsPar(runningNetVsPar)}</span>)
    } else if (gross > 0) {
      // Solo con la tecla X (skins) la columna se angosta y puede faltar ancho para «Gross +12 · 1 fuera»: ahí, en
      // columna angosta, va la cifra sola («+12 · 1 fuera»; el vs par sin rótulo es la convención y en un juego gross no
      // hay neto con que confundirlo; nunca una sigla inventada como «G», Fable 10-dic). Depende de la tecla y no de si
      // el jugador ya tiene una X: así todas las filas del grupo se ven iguales. Sin tecla X dice siempre «Gross +1».
      partes.push(
        <span key="tot" data-testid="cifra-de-la-vuelta" style={total}>
          {onFueraDelHoyo ? <RotuloAbreviable largo="Gross" /> : 'Gross '}{formatVsPar(vsPar)}
        </span>,
      )
    }
  }
  // Hoyos con X: no suman golpes (ni par al vs par); se cuentan aparte, en palabras («1 fuera», no «1X», que se lee
  // como multiplicador).
  if (cuantasX > 0) partes.push(<span key="x" style={{ fontWeight: 600 }}>{cuantasX} fuera</span>)
  if (noSeJuegaElHoyo && hoyoDado?.estado !== 'gano') partes.push(<span key="nsj" style={{ fontWeight: 600 }}>No se juega</span>)
  // Stroke play neto: el gross de la vuelta también (Fable 10-dic), en su propia línea: en la de «HCP · Neto» no cabe a
  // 360 px de ancho. Manda el neto (negrita, es lo que puntúa); el gross va atenuado y es un extra: con 4 jugadores en
  // pantalla baja (`lineaExtra`) se esconde para que el cuarto jugador no quede bajo la barra. Ni match play (se juega por hoyos) ni
  // stableford (sus puntos ya resumen la vuelta).
  const grossDelNeto = muestraCifraNeta && formatoJuego === 'stroke_play' && played > 0 && gross > 0
    ? <span key="gross" data-testid="gross-de-la-vuelta" style={{ flexBasis: '100%', display: DENSIDAD_SCORER.lineaExtra }}>Gross {formatVsPar(vsPar)}</span>
    : null
  const detalle = <>{unirDetalle(partes)}{grossDelNeto}</>

  const conTeclaX = Boolean(onFueraDelHoyo)

  return (
    <div id={anclaDeTarjetaDelHoyo(j.id)} style={{
      background: theme.card,
      borderRadius: '14px',
      scrollMarginTop: '96px',
      border: faltaGolpe ? BORDE_FALTAN_GOLPES : `1px solid ${theme.border}`,
      padding: `calc(${DENSIDAD_SCORER.filaPy} + 4px) 12px`,
    }}>
      <FilaDeAnotacion
        nombre={j.nombre} golpesQueRecibe={golpesQueRecibe} detalle={detalle}
        // Quien dio el hoyo no la ve, pero guarda su alto: la tarjeta no salta bajo el dedo (Fable #1000 P2-2).
        debajo={hoyoDado && <ChipGanaElHoyo gano={hoyoDado.estado === 'gano'} porConfirmar={Boolean(hoyoDado.porConfirmar)} onTocar={hoyoDado.onTocar} theme={theme} oculto={hoyoDado.estado === 'perdio'} />}
        golpes={playerScore} sinGolpesQueAnotar={sinGolpesQueAnotar} resaltado={porReemplazar} onChange={onChange}
        dio={hoyoDado?.estado === 'perdio'} accion={accion} theme={theme}
        anchoBoton={conTeclaX ? ANCHO_BOTON_FILA_CON_TECLA_EXTRA : ANCHO_BOTON_FILA}
        // Skins: tecla X («Fuera del hoyo»). Marca el hoyo sin golpes.
        despues={onFueraDelHoyo && (
          <button
            type="button"
            onClick={onFueraDelHoyo}
            aria-label="Fuera del hoyo"
            aria-pressed={conX}
            style={{
              // 8 px más de aire que entre − y +: la X no es un golpe más, y un dedo apurado no la toca por el +.
              marginLeft: '8px',
              width: '44px', height: DENSIDAD_SCORER.altoBoton, borderRadius: '14px',
              fontSize: '20px', fontWeight: 700,
              background: conX ? theme.text : 'var(--bg)',
              color: conX ? 'var(--bg)' : theme.text,
              border: porReemplazar ? '1px solid rgba(196,153,42,0.55)' : `1px solid ${conX ? theme.text : theme.buttonBorder}`,
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              touchAction: 'manipulation', userSelect: 'none',
              transition: 'background 0.2s, border 0.2s',
            }}
          >
            X
          </button>
        )}
        numero={noSeJuegaElHoyo ? (
          <HoyoQueNoSeJuega theme={theme} sinTexto compacto />
        ) : (
          <NumeroDeLaFila anotado={playerScore != null || conX} reemplazable={porReemplazar} bajo={bajoElNumero} reservaBajo={muestraTotales} theme={theme}>
            {conX ? 'X' : playerScore ?? <ParSinAnotar par={par} />}
          </NumeroDeLaFila>
        )}
      />
      {faltaGolpe && <AvisoFaltanGolpes />}
    </div>
  )
}
