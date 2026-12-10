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
import { faltaHandicapDeClub, integrantesQueSeMuestran } from '@/golf/ronda-libre/equipos-de-club'
import type { DrivesDeUnEquipo } from '../hooks/useDrivesDelScorer'
import { DrivesDelEquipo } from './DrivesDelEquipo'
import { AvisoFaltanGolpes, BORDE_FALTAN_GOLPES, ParSinAnotar } from './MarcasDelNumeroDelHoyo'
import { anclaDeTarjetaDelHoyo } from '../hooks/usePasoDeHoyo'
import { ControlesDeGolpes } from './ControlesDeGolpes'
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
  /** Un cierre frenado llevó a este hoyo y al equipo le faltan los golpes (`usePasoDeHoyo.faltaGolpe`). */
  faltaGolpe?: boolean
  /** Acción en la esquina de la tarjeta (tarjeta de torneo: el «⋯» de opciones, que abre «Se retiró»). */
  accion?: ReactNode
}

/** Scramble / Foursome: UN score por equipo por hoyo (vive en ronda_equipos). */
export function SharedBallTeamCard({
  equipo, formatoJuego, modoJuego, currentHole, par, totales: tot,
  foursomeInvertido, onToggleInvertido, onChange, drives, drivesDeshabilitados, faltaDrive, theme, onHandicap,
  faltaGolpe, accion,
}: SharedBallTeamCardProps) {
  const teamScore = equipo.scores[String(currentHole)]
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
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: '8px', marginTop: '2px' }}>
      <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--brand-on-bg)' }}>
        Tira: {teePlayerEnHoyo(currentHole, equipo.jugadorNombres[0], equipo.jugadorNombres[1], foursomeInvertido)}
      </span>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onToggleInvertido()
        }}
        style={{
          minHeight: '44px', fontSize: '13px', fontWeight: 600, color: theme.textMuted,
          background: 'transparent', border: 'none', padding: '0 4px', cursor: 'pointer',
          textDecoration: foursomeInvertido ? 'none' : 'underline', textUnderlineOffset: '3px', touchAction: 'manipulation',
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
      <CabeceraDeLaPareja
        nombre={equipo.nombre} integrantes={integrantes} accion={accion}
        resultado={tot && tot.holesPlayed > 0 ? vsParPrincipal : null}
        etiquetaDelResultado={esNeto ? 'Neto' : 'Gross'}
        chip={conChipDeHcp ? <ChipDeHandicap nombre={equipo.nombre} handicap={hcpQueSeMuestra} falta={faltaHcp} onTocar={onHandicap} theme={theme} /> : null}
        theme={theme}
      >
        {tiraDelFoursome}
      </CabeceraDeLaPareja>
      <ControlesDeGolpes golpes={teamScore} sinGolpesQueAnotar={false} resaltado={false} pending={false} onChange={onChange} theme={theme}>
        <div style={{ textAlign: 'center', minWidth: '80px' }}>
          <div className="num" style={{ fontSize: '40px', fontWeight: 700, lineHeight: 1, color: teamScore != null ? theme.scoreText : theme.scoreDimmed }}>
            {teamScore == null ? <ParSinAnotar par={par} /> : teamScore}
          </div>
          {teamScore != null && chipStyle && (
            <div style={{
              padding: '2px 10px', borderRadius: '12px', fontSize: '13px', fontWeight: 600,
              ...chipStyle,
              display: 'inline-block', marginTop: '4px',
            }}>
              {chipLabelCorto(teamDiff)}
            </div>
          )}
        </div>
      </ControlesDeGolpes>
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
 * Cabecera del equipo (diseño v26 del anotador de la salida, la misma en todos los scorers de pareja: bola compartida y Best Ball): a la izquierda el nombre del equipo (grande, una
 * línea) y los nombres de pila; a la derecha cómo va (neto, o gross si no hay neto) y el HCP; en la esquina, su acción
 * (el «⋯» del retiro), lejos del nombre: pegada a él se leía como un estado («Se retiró»; simulación LB 9-dic).
 */
export function CabeceraDeLaPareja({ nombre, integrantes, accion, resultado, etiquetaDelResultado, chip, theme, children }: {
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
            <span className="num" style={{ fontSize: '20px', fontWeight: 700, lineHeight: 1.2, color: theme.text }}>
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
function ChipDeHandicap({ nombre, handicap, falta, onTocar, theme }: {
  nombre: string
  handicap: number | null
  falta: boolean
  onTocar?: () => void
  theme: ScorerTheme
}) {
  const texto = falta ? (onTocar ? 'Poner hándicap' : 'Falta el hándicap') : `HCP ${formatearHandicap(handicap ?? 0)}`
  if (!onTocar) {
    return (
      <span className={falta ? undefined : 'num'} style={{
        fontSize: falta ? '13px' : '14px', fontWeight: falta ? 600 : 400,
        color: falta ? 'var(--brand-on-bg)' : theme.textMuted,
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
        fontSize: falta ? '13px' : '14px', fontWeight: 600, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums',
        color: falta ? 'var(--brand-on-bg)' : theme.textMuted,
        background: falta ? 'rgba(196,153,42,0.10)' : 'transparent',
        border: `1px solid ${falta ? 'rgba(196,153,42,0.55)' : theme.border}`,
      }}
    >
      {texto}
    </button>
  )
}
