// El hándicap inscrito (índice en WHS) de un jugador, editable al tocarlo. La comparten la tabla de jugadores
// (antes de iniciar y en juego) y Scoring → Resumen: mismo editor (`useHcpEditor`), misma celda.

import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import type { UseHcpEditorReturn } from '../scoring/hooks/useHcpEditor'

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
}

export function CeldaHandicapInscrito({ playerId, nombre, inscrito, respaldo = '--', editor, hcpCalcMode }: Props) {
  const { rotulo, enFrase, formatear } = presentacionHandicapInscrito(hcpCalcMode)
  const guardando = editor.guardando.has(playerId)

  if (editor.editingId !== playerId) {
    const texto = inscrito != null ? formatear(inscrito) : respaldo
    return (
      <button
        type="button"
        onClick={() => editor.startEdit(playerId, inscrito)}
        aria-label={`Editar ${enFrase} de ${nombre}: ${texto}`}
        title={`Editar ${enFrase}`}
        style={{ background: 'transparent', border: '1px solid var(--border-md)', borderRadius: '8px', color: 'var(--brand-on-bg)', cursor: 'pointer', minHeight: '44px', minWidth: '56px', padding: '8px 12px', fontSize: '16px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
      >
        {texto}
      </button>
    )
  }
  return (
    <>
      {/* ≥44 px de alto y 16 px de fuente: tocable con guante y sin el zoom de iOS al enfocar. */}
      <input
        type="text"
        enterKeyHint="done"
        aria-label={`${rotulo} de inscripción`}
        aria-busy={guardando}
        autoFocus
        disabled={guardando}
        value={editor.editValue}
        onChange={(e) => editor.setEditValue(e.target.value)}
        onBlur={() => editor.salir(playerId)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') editor.save(playerId)
          if (e.key === 'Escape') editor.cancel()
        }}
        style={{ width: '72px', minHeight: '44px', background: 'var(--bg)', border: '1px solid var(--brand-on-bg)', borderRadius: '8px', color: 'var(--text)', textAlign: 'center', fontSize: '16px', padding: '8px', outline: 'none', opacity: guardando ? 0.6 : 1 }}
      />
      {guardando && <div role="status" style={{ color: 'var(--text-2)', fontSize: '12px', marginTop: '4px' }}>Guardando…</div>}
    </>
  )
}
