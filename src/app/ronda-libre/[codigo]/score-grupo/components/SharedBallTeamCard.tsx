'use client'

import type { ReactNode } from 'react'

import { scoreChipStyle } from '@/lib/score-tokens'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { teePlayerEnHoyo, type TotalesBolaCompartida } from '@/golf/formats'
import { formatVsPar } from '@/golf/share/vs-par'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { FormatoJuego, ModoJuego } from '@/types/ronda'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { chipLabelCorto } from './chip-label'
import { puedeSumarGolpe, puedeRestarGolpe } from '@/golf/ronda-libre/golpes-por-hoyo'
import { faltaHandicapDeClub, integrantesQueSeMuestran } from '@/golf/ronda-libre/equipos-de-club'
import type { DrivesDeUnEquipo } from '../hooks/useDrivesDelScorer'
import { DrivesDelEquipo } from './DrivesDelEquipo'
import { AvisoFaltanGolpes, BORDE_FALTAN_GOLPES, NumeroVacioDelHoyo } from './NumeroVacioDelHoyo'
import { anclaDeTarjetaDelHoyo } from '../hooks/usePasoDeHoyo'
import { lineaDeNombresDeLaPareja, nombresConTexto } from '@/lib/ronda/nombres-de-la-pareja'

interface SharedBallTeamCardProps {
  equipo: EquipoDelScorer
  /** Sólo scramble / foursome (la tarjeta se monta con `isSharedBallFormat`). */
  formatoJuego: FormatoJuego
  modoJuego: ModoJuego
  currentHole: number
  par: number
  /** Totales del equipo con el MISMO motor que el leaderboard (`useGrupoScoreboard.totalesDeEquipo`, #602). */
  totales: TotalesBolaCompartida | null
  foursomeInvertido: boolean
  onToggleInvertido: () => void
  onChange: (delta: number) => void
  /** Drives del scramble (`useDrivesDelScorer`), solo si el equipo los anota. Sin esto la tarjeta es la de siempre. */
  drives?: DrivesDeUnEquipo | null
  /** Tarjeta congelada (finalizando, descartando): no se marcan drives. */
  drivesDeshabilitados?: boolean
  /** Se intentó avanzar sin el drive de este equipo en el hoyo (`DrivesDelEquipo.falta`). */
  faltaDrive?: boolean
  theme: ScorerTheme
  /**
   * Equipo de club en neto que este celular escribe (`useHandicapDeEquipo.puedeEscribir`): el chip del hándicap abre
   * la hoja («Poner hándicap» o «HCP n» para corregirlo). Sin esto el chip es solo texto.
   */
  onHandicap?: () => void
  /** Tarjeta de torneo (`usePasoDeHoyo`): el hoyo sin anotar se ve vacío y no con el par en gris. */
  sinValorPorDefecto?: boolean
  /** Se intentó avanzar sin los golpes de este equipo en el hoyo (`usePasoDeHoyo.faltaGolpe`). */
  faltaGolpe?: boolean
  /** Acción junto al nombre (tarjeta de torneo: «Se retiró»). */
  accion?: ReactNode
  /**
   * `salida`: la cabecera del anotador de la salida (diseño v26, dos parejas en una pantalla): el apellido grande, debajo
   * los nombres sin el apellido común («Juan José · Tomás», hasta dos líneas), el resultado a la derecha y el HCP
   * debajo. Sin esto, la de siempre.
   */
  cabecera?: 'tarjeta' | 'salida'
}

/** Scramble / Foursome: UN score por equipo por hoyo (vive en ronda_equipos). */
export function SharedBallTeamCard({
  equipo, formatoJuego, modoJuego, currentHole, par, totales: tot,
  foursomeInvertido, onToggleInvertido, onChange, drives, drivesDeshabilitados, faltaDrive, theme, onHandicap,
  sinValorPorDefecto, faltaGolpe, accion, cabecera = 'tarjeta',
}: SharedBallTeamCardProps) {
  const teamScore = equipo.scores[String(currentHole)]
  const displayTeamScore = teamScore ?? par
  const teamDiff = teamScore != null ? teamScore - par : 0
  const chipStyle = teamScore != null ? scoreChipStyle(teamScore, par) : null
  // En neto 9h el handicap de equipo (escala 18h) se reparte por la mitad, igual que en el board.
  // Equipo de club sin su hándicap (se crea sin él): el motor lo juega como 0, así que su neto ES el gross. Se muestra
  // en gross y el chip dice que falta; nunca «HCP 0» ni un «Neto» que no es.
  const faltaHcp = faltaHandicapDeClub(equipo, modoJuego)
  const esNeto = modoJuego === 'neto' && !faltaHcp
  const vsParPrincipal = tot ? (esNeto ? tot.overUnderNeto : tot.overUnderGross) : 0
  const integrantes = nombresConTexto(integrantesQueSeMuestran(equipo, equipo.jugadorNombres))
  // El handicap de equipo sólo juega en neto.
  const hcpQueSeMuestra = esNeto ? equipo.handicap_equipo : null
  const conChipDeHcp = hcpQueSeMuestra != null || faltaHcp

  const tiraDelFoursome = formatoJuego === 'foursome' && equipo.jugadorNombres.length === 2 ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
      <span style={{ fontSize: '10px', color: 'var(--brand-on-bg)' }}>
        Tira: {teePlayerEnHoyo(currentHole, equipo.jugadorNombres[0], equipo.jugadorNombres[1], foursomeInvertido)}
      </span>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onToggleInvertido()
        }}
        style={{
          fontSize: '9px', fontWeight: 600, color: 'var(--text-3)',
          background: foursomeInvertido ? 'rgba(196,153,42,0.12)' : 'rgba(0,0,0,0.04)',
          border: `1px solid ${foursomeInvertido ? 'rgba(196,153,42,0.3)' : 'var(--border)'}`,
          borderRadius: '8px', padding: '2px 8px', cursor: 'pointer',
          lineHeight: 1.4,
        }}
      >
        {foursomeInvertido ? 'Orden invertido' : 'Invertir orden'}
      </button>
    </div>
  ) : null

  return (
    <div id={anclaDeTarjetaDelHoyo(equipo.id)} style={{
      background: theme.card, borderRadius: '14px', scrollMarginTop: '96px',
      border: faltaGolpe ? BORDE_FALTAN_GOLPES : `1px solid ${theme.border}`, padding: '12px 14px',
    }}>
      {cabecera === 'salida' ? (
        <CabeceraEnLaSalida
          nombre={equipo.nombre} integrantes={integrantes} accion={accion}
          resultado={tot && tot.holesPlayed > 0 ? vsParPrincipal : null}
          etiquetaDelResultado={esNeto ? 'Neto' : 'Gross'}
          chip={conChipDeHcp ? <ChipDeHandicap nombre={equipo.nombre} handicap={hcpQueSeMuestra} falta={faltaHcp} onTocar={onHandicap} theme={theme} grande /> : null}
          theme={theme}
        >
          {tiraDelFoursome}
        </CabeceraEnLaSalida>
      ) : (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: theme.text, letterSpacing: '0.02em', textTransform: 'uppercase' as const }}>{equipo.nombre}</div>
            {accion}
          </div>
          {/* Un equipo de club en gross no tiene ni integrantes ni HCP: sin fila vacía bajo el nombre. */}
          {(integrantes.length > 0 || conChipDeHcp) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
              {integrantes.map((nombre, i) => (
                <span
                  key={`${equipo.id}-jugador-${i}`}
                  style={{
                    fontSize: '11px',
                    fontWeight: 500,
                    color: theme.textMuted,
                    background: 'rgba(196,153,42,0.08)',
                    border: '1px solid rgba(196,153,42,0.2)',
                    borderRadius: '10px',
                    padding: '2px 8px',
                    lineHeight: 1.3,
                  }}
                >
                  {nombre}
                </span>
              ))}
              {conChipDeHcp && (
                <ChipDeHandicap
                  nombre={equipo.nombre}
                  handicap={hcpQueSeMuestra}
                  falta={faltaHcp}
                  onTocar={onHandicap}
                  theme={theme}
                />
              )}
            </div>
          )}
          {tiraDelFoursome}
        </div>
        {tot && tot.holesPlayed > 0 && (
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: '6px' }}>
              {esNeto && <span style={{ fontSize: '10px', color: theme.textFaint, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' as const }}>Neto</span>}
              {/* El total en --text: los colores de resultado viven solo en ScoreSymbol (DESIGN §13); el signo ya dice el sentido. */}
              <span style={{ fontSize: '13px', fontWeight: 700, color: theme.text, fontFamily: '"DM Mono", monospace' }}>{formatVsPar(vsParPrincipal)}</span>
            </div>
            <div style={{ fontSize: '11px', color: theme.textMuted, fontFamily: '"DM Mono", monospace', marginTop: '2px' }}>
              {esNeto ? `Gross ${formatVsPar(tot.overUnderGross)} · ${tot.totalGross}` : tot.totalGross}
            </div>
          </div>
        )}
      </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
        <button
          onClick={() => onChange(-1)}
          disabled={!puedeRestarGolpe(teamScore)}
          style={{
            width: '52px', height: '52px', borderRadius: '14px', fontSize: '24px', fontWeight: 300,
            background: 'var(--bg)', color: theme.text, border: `1px solid ${theme.buttonBorder}`,
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            touchAction: 'manipulation', userSelect: 'none',
            opacity: puedeRestarGolpe(teamScore) ? 1 : 0.3,
          }}
        >{'−'}</button>
        {sinValorPorDefecto && teamScore == null ? (
          <NumeroVacioDelHoyo par={par} onTocar={() => onChange(0)} theme={theme} />
        ) : (
        <div style={{ textAlign: 'center', minWidth: '80px' }}>
          <div style={{ fontFamily: 'var(--font-dm-mono), "DM Mono", ui-monospace, monospace', fontSize: '42px', fontWeight: 700, lineHeight: 1, color: teamScore != null ? theme.scoreText : theme.scoreDimmed, fontVariantNumeric: 'tabular-nums' }}>
            {displayTeamScore}
          </div>
          {teamScore != null && chipStyle && (
            <div style={{
              padding: '2px 10px', borderRadius: '12px', fontSize: '10px', fontWeight: 500,
              ...chipStyle,
              display: 'inline-block', marginTop: '4px',
            }}>
              {chipLabelCorto(teamDiff)}
            </div>
          )}
        </div>
        )}
        <button
          onClick={() => onChange(1)}
          disabled={!puedeSumarGolpe(teamScore)}
          style={{
            width: '52px', height: '52px', borderRadius: '14px', fontSize: '24px', fontWeight: 600,
            background: theme.gold, color: 'var(--brand-dark)', border: 'none',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            touchAction: 'manipulation', userSelect: 'none',
            opacity: puedeSumarGolpe(teamScore) ? 1 : 0.3,
          }}
        >+</button>
      </div>
      {faltaGolpe && <AvisoFaltanGolpes />}
      {drives && (
        <div id={anclaDeDrives(equipo.id)} style={{ scrollMarginTop: '96px' }}>
        <DrivesDelEquipo
          jugadores={drives.jugadores}
          driveDelHoyo={drives.driveDelHoyo}
          conteo={drives.conteo}
          minimo={drives.minimo}
          aviso={drives.aviso}
          onElegir={drives.elegir}
          falta={faltaDrive}
          deshabilitado={drivesDeshabilitados}
          theme={theme}
        />
        </div>
      )}
    </div>
  )
}

/** Ancla del bloque de drives del equipo: el scorer lleva la vista ahí cuando falta el drive. */
export function anclaDeDrives(equipoId: string): string {
  return `drives-${equipoId}`
}

/**
 * Cabecera de la pareja en el anotador de la salida (diseño v26): a la izquierda el nombre del equipo (grande, una
 * línea) y los nombres de pila; a la derecha cómo va (neto, o gross si no hay neto) y el HCP; en la esquina, su acción
 * (el «⋯» del retiro), lejos del nombre: pegada a él se leía como un estado («Se retiró»; simulación LB 9-dic).
 */
function CabeceraEnLaSalida({ nombre, integrantes, accion, resultado, etiquetaDelResultado, chip, theme, children }: {
  nombre: string
  integrantes: readonly string[]
  accion?: ReactNode
  /** Contra el par (`formatVsPar`); null = todavía sin hoyos jugados. */
  resultado: number | null
  /** Qué es el resultado: «Neto» o «Gross» (sin rótulo, «−1» y «E» no decían si eran neto; revisión UX LB Open A3). */
  etiquetaDelResultado: 'Neto' | 'Gross'
  /** El chip del hándicap (`ChipDeHandicap`), ya formateado. */
  chip: ReactNode
  theme: ScorerTheme
  children?: ReactNode
}) {
  const nombres = lineaDeNombresDeLaPareja(integrantes)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 }}>
          <div style={{
            fontSize: '16px', fontWeight: 700, color: theme.text, letterSpacing: '0.04em', textTransform: 'uppercase' as const,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
          }}>{nombre}</div>
        </div>
        {nombres && (
          // Hasta dos líneas (`lineaDeNombresDeLaPareja`: corte después de « ·», un nombre por línea si cabe): lo que
          // distingue a padre e hijo va al final y una sola línea con «…» lo escondería. Más allá de dos, «…»; `anywhere`
          // solo parte una palabra que sola no cabe en el ancho.
          <div style={{
            fontSize: '14px', color: theme.textMuted, marginTop: '2px', overflow: 'hidden',
            display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflowWrap: 'anywhere',
          }}>
            {nombres}
          </div>
        )}
        {children}
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
        {resultado != null && (
          // En --text, no en celeste / azul: los colores de resultado viven solo en ScoreSymbol (DESIGN §13).
          <span data-testid="resultado-de-la-pareja" style={{ display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: theme.textMuted, letterSpacing: '0.04em', textTransform: 'uppercase' as const }}>
              {etiquetaDelResultado}
            </span>
            <span style={{ fontSize: '20px', fontWeight: 700, lineHeight: 1.2, color: theme.text, fontFamily: '"DM Mono", monospace' }}>
              {formatVsPar(resultado)}
            </span>
          </span>
        )}
        {chip}
      </div>
      {accion && <div style={{ flexShrink: 0, margin: '-2px -8px 0 -8px' }}>{accion}</div>}
    </div>
  )
}

/**
 * El hándicap del equipo bajo su nombre. Falta (equipo de club en neto sin número): «Poner hándicap» (botón) o «Falta el hándicap» (texto), en dorado
 * de texto (`--brand-on-bg`, AA sobre la tarjeta en los dos temas). Con `onTocar` es un botón de 44 px de alto que
 * abre la hoja para escribirlo o corregirlo; sin él es texto (lo escribe otro celular).
 */
function ChipDeHandicap({ nombre, handicap, falta, onTocar, theme, grande = false }: {
  nombre: string
  handicap: number | null
  falta: boolean
  onTocar?: () => void
  theme: ScorerTheme
  /** En la cabecera de la salida: «HCP 4» a 14 px, con el texto de los nombres. */
  grande?: boolean
}) {
  const texto = falta ? (onTocar ? 'Poner hándicap' : 'Falta el hándicap') : `HCP ${formatearHandicap(handicap ?? 0)}`
  if (!onTocar) {
    return (
      <span style={{
        fontSize: grande ? '14px' : falta ? '12px' : '11px', fontWeight: falta ? 600 : 400,
        color: falta ? 'var(--brand-on-bg)' : grande ? theme.textMuted : theme.textFaint, fontFamily: falta ? undefined : '"DM Mono", monospace',
      }}>
        {texto}
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onTocar() }}
      aria-label={falta ? `Poner hándicap de ${nombre}` : `${texto}. Cambiar el hándicap de ${nombre}`}
      style={{
        minHeight: '44px', padding: '0 12px', borderRadius: '22px', cursor: 'pointer', touchAction: 'manipulation',
        display: 'inline-flex', alignItems: 'center',
        fontSize: falta ? '13px' : '12px', fontWeight: 600, lineHeight: 1.2,
        fontFamily: falta ? undefined : '"DM Mono", monospace',
        color: falta ? 'var(--brand-on-bg)' : theme.textMuted,
        background: falta ? 'rgba(196,153,42,0.10)' : 'transparent',
        border: `1px solid ${falta ? 'rgba(196,153,42,0.55)' : theme.border}`,
      }}
    >
      {texto}
    </button>
  )
}
