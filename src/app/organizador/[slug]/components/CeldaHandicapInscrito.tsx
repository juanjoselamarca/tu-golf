// El hándicap inscrito (índice en WHS) de un jugador, editable al tocarlo. La comparten la tabla de jugadores
// (antes de iniciar y en juego) y Scoring → Resumen: mismo editor (`useHcpEditor`), misma celda.
// En un torneo WHS la fila del panel suma la casilla del HCP (`CeldaHcpDelInscrito`): escribes uno, sale el otro.

import type { CSSProperties } from 'react'
import { formatearHandicap, PLACEHOLDER_CAMPO_HANDICAP_ANGOSTO, presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import type { CampoEditado, EdicionPorHcp, UseHcpEditorReturn } from '../scoring/hooks/useHcpEditor'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  playerId: string
  nombre: string
  /** Lo inscrito hoy (`players.handicap_at_registration`): lo que el editor precarga y la ruta compara. */
  inscrito: number | null
  /** Texto cuando no hay nada inscrito (el Resumen muestra el hándicap con que juega el board). */
  respaldo?: string
  editor: UseHcpEditorReturn
  /** `tournaments.hcp_calc_mode`: rótulo y formato. */
  hcpCalcMode: string | null | undefined
  /** Le falta el dato con que puntúa (`sinIndiceEnNingunaParte`): la casilla se marca. */
  falta?: boolean
  /** El número sin caja (lista de inscritos v4). */
  plana?: Plana
}

/**
 * Casilla de número tocable: ≥44 px, cifras tabulares; borde dorado si falta el dato. `plana` (lista de inscritos,
 * pantalla 6 del diseño v4): el número solo, alineado a la derecha, sin caja; se sigue editando al tocarlo.
 */
function estiloCasilla(falta: boolean, plana: Plana = null): CSSProperties {
  const base: CSSProperties = {
    background: 'transparent', border: falta ? '2px solid var(--brand)' : '1px solid var(--border-md)', borderRadius: '8px',
    color: 'var(--brand-on-bg)', cursor: 'pointer', minHeight: '44px', minWidth: '56px', padding: '8px 12px',
    fontSize: FONT_SIZE.body, fontWeight: 600, fontVariantNumeric: 'tabular-nums',
  }
  if (!plana) return base
  return {
    ...base, border: falta ? '2px solid var(--brand)' : '1px solid transparent', color: 'var(--text)', minWidth: '44px',
    padding: '8px 4px', textAlign: 'right', fontSize: FONT_SIZE.h2, fontWeight: plana === 'fuerte' ? 700 : 400,
  }
}

/** La casilla sin caja: `normal` (el índice) o `fuerte` (el HCP, que es lo que se juega). */
type Plana = 'normal' | 'fuerte' | null

/** La casilla abierta: la misma para el índice y el HCP (el editor sabe cuál guarda). */
function CasillaEnEdicion({ playerId, campo, rotulo, editor }: { playerId: string; campo: CampoEditado; rotulo: string; editor: UseHcpEditorReturn }) {
  const guardando = editor.guardando.has(playerId)
  // Una columna: «Guardando…» va bajo la casilla, no como otra columna que aplasta el nombre en la fila.
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {/* ≥44 px de alto y 16 px de fuente: tocable con guante y sin el zoom de iOS al enfocar. */}
      <input
        type="text"
        enterKeyHint="done"
        aria-label={`${rotulo} de inscripción`}
        aria-busy={guardando}
        autoFocus
        disabled={guardando}
        // Sin dato parte vacía (nunca con «--»); con dato, todo seleccionado: lo que se escribe lo reemplaza.
        placeholder={PLACEHOLDER_CAMPO_HANDICAP_ANGOSTO}
        onFocus={(e) => e.currentTarget.select()}
        // Sin autocorrección ni puntuación inteligente del iPhone (convierte «--» en «—»).
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={editor.editValue}
        onChange={(e) => editor.setEditValue(e.target.value)}
        onBlur={() => editor.salir(playerId, campo)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') editor.save(playerId, campo)
          if (e.key === 'Escape') editor.cancel()
        }}
        style={{ width: '72px', minHeight: '44px', background: 'var(--bg)', border: '1px solid var(--brand-on-bg)', borderRadius: '8px', color: 'var(--text)', textAlign: 'center', fontSize: FONT_SIZE.body, padding: '8px', outline: 'none', opacity: guardando ? 0.6 : 1 }}
      />
      {guardando && <div role="status" style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, marginTop: '4px' }}>Guardando…</div>}
    </div>
  )
}

const abierta = (editor: UseHcpEditorReturn, playerId: string, campo: CampoEditado) =>
  editor.editingId === playerId && editor.campo === campo

export function CeldaHandicapInscrito({ playerId, nombre, inscrito, respaldo = '--', editor, hcpCalcMode, falta = false, plana = null }: Props) {
  const { rotulo, enFrase, formatear } = presentacionHandicapInscrito(hcpCalcMode)
  if (abierta(editor, playerId, 'inscrito')) return <CasillaEnEdicion playerId={playerId} campo="inscrito" rotulo={rotulo} editor={editor} />
  const texto = inscrito != null ? formatear(inscrito) : respaldo
  return (
    <button
      type="button"
      onClick={() => editor.startEdit(playerId, inscrito)}
      aria-label={`Editar ${enFrase} de ${nombre}: ${texto}`}
      title={`Editar ${enFrase}`}
      style={estiloCasilla(falta, plana)}
    >
      {texto}
    </button>
  )
}

/**
 * El HCP visible del inscrito con su tee (`hcpVisibleDelInscrito`: a 18, o a los 9 que se juegan en una copa del LB Open), editable en un torneo WHS: lo escrito se
 * guarda como el índice que lo da (`useHcpEditor` con `porHcp`). Sin conversión posible (sin cancha), solo se lee.
 */
export function CeldaHcpDelInscrito({ playerId, nombre, inscrito, hcp, aIndice, editor, falta = false, escala = null, plana = null, vacio = '--' }: {
  playerId: string
  nombre: string
  inscrito: number | null
  /** HCP que se ve hoy; null si no hay índice o la cancha no lo permite calcular. */
  hcp: number | null
  /** null = no editable acá (retirado, torneo cerrado, sin cancha). */
  aIndice: EdicionPorHcp['aIndice'] | null
  editor: UseHcpEditorReturn
  falta?: boolean
  /** Aclaración de la escala (`aclaracionDeLaEscala`): «Front 9» / «Back 9» en una copa de 9; null en la de 18. Va en el nombre
   * accesible; a la vista lo pone la fila bajo la casilla. */
  escala?: string | null
  plana?: Plana
  /** Lo que se ve sin HCP. */
  vacio?: string
}) {
  const rotulo = escala ? `HCP · ${escala}` : 'HCP'
  if (abierta(editor, playerId, 'hcp')) return <CasillaEnEdicion playerId={playerId} campo="hcp" rotulo={rotulo} editor={editor} />
  const texto = hcp != null ? formatearHandicap(hcp) : vacio
  if (!aIndice) return <span style={{ ...estiloCasilla(false, plana), cursor: 'default', display: 'inline-flex', alignItems: 'center', justifyContent: plana ? 'flex-end' : 'center', border: '1px solid transparent' }}>{texto}</span>
  return (
    <button
      type="button"
      onClick={() => editor.startEdit(playerId, inscrito, { actual: hcp, aIndice })}
      aria-label={`Editar ${rotulo} de ${nombre}: ${texto}`}
      title={`Editar ${rotulo}`}
      style={estiloCasilla(falta, plana)}
    >
      {texto}
    </button>
  )
}
