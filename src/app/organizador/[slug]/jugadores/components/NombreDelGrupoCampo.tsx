'use client'

import { useRef, useState } from 'react'
import { inputStyle } from '../styles'
import { FONT_SIZE } from '@/lib/font-size'

/** Largo máximo del nombre de un grupo: cabe en la card, la hoja de salida y el scorer. */
export const MAX_NOMBRE_GRUPO = 30

interface Props {
  grupoId: string
  /** El nombre guardado. */
  nombre: string
  /** Guarda el nombre; false = no se guardó (el campo vuelve al guardado). */
  onGuardar: (grupoId: string, nombre: string) => Promise<boolean>
  /** Con «Eliminar»: va detrás de «⋯» (44 px), aparte del nombre; sin basurero suelto en la tarjeta (DESIGN §13). */
  eliminar?: { etiqueta: string; deshabilitado: boolean; onEliminar: () => void } | null
}

const lapiz = (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)
const itemDelMenu = {
  flex: 1, minHeight: '44px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border-md)', background: 'transparent',
  fontSize: FONT_SIZE.body, fontWeight: 600, cursor: 'pointer', touchAction: 'manipulation' as const,
}

/**
 * El nombre de un grupo, renombrable antes de iniciar (decisión de Juanjo, 07-dic: la app lo nombra solo, «Equipo 3»,
 * y el organizador puede tocarlo y escribir otro, p. ej. «Lamarca» en el Padre-Hijo). Se guarda al salir del campo o
 * con Enter; Escape o vacío vuelven al guardado. El padre lo monta con `key` = nombre guardado.
 */
export function NombreDelGrupoCampo({ grupoId, nombre, onGuardar, eliminar = null }: Props) {
  const [editando, setEditando] = useState(false)
  const [menu, setMenu] = useState(false)
  const [valor, setValor] = useState(nombre)
  const [guardando, setGuardando] = useState(false)
  // Escape desmonta el campo con foco; si el navegador dispara blur al sacarlo, no debe guardar lo tipeado.
  const cancelado = useRef(false)

  const terminar = async () => {
    if (cancelado.current) { cancelado.current = false; return }
    const limpio = valor.trim().replace(/\s+/g, ' ')
    if (!limpio || limpio === nombre || guardando) { setValor(nombre); setEditando(false); return }
    setGuardando(true)
    const ok = await onGuardar(grupoId, limpio)
    setGuardando(false)
    if (!ok) setValor(nombre)
    setEditando(false)
  }

  if (editando) {
    return (
      <input
        type="text"
        // inputStyle apaga el outline: el foco con teclado se ve con el anillo dorado, como el resto de la tarjeta.
        className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-on-bg)]"
        aria-label={`Nombre de ${nombre}`}
        value={valor}
        maxLength={MAX_NOMBRE_GRUPO}
        disabled={guardando}
        autoFocus
        enterKeyHint="done"
        onChange={(e) => setValor(e.target.value)}
        onBlur={terminar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
          if (e.key === 'Escape') { cancelado.current = true; setValor(nombre); setEditando(false) }
        }}
        style={{ ...inputStyle, width: '100%', minWidth: 0, minHeight: '44px', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)', opacity: guardando ? 0.6 : 1 }}
      />
    )
  }

  const editar = () => { cancelado.current = false; setValor(nombre); setMenu(false); setEditando(true) }

  // Se renombra tocando el nombre (decisión de Juanjo, 07-dic); el lápiz es solo la pista.
  const botonDelNombre = (
    <button
      type="button"
      onClick={editar}
      aria-label={`Cambiar el nombre de ${nombre}`}
      title="Cambiar el nombre"
      style={{
        display: 'flex', alignItems: 'center', gap: '6px', minWidth: '44px', maxWidth: '100%', minHeight: '44px', padding: 0,
        background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 600,
        textAlign: 'left',
      }}
    >
      <span style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{nombre}</span>
      <span style={{ color: 'var(--text-3)', display: 'inline-flex' }}>{lapiz}</span>
    </button>
  )

  if (!eliminar) return botonDelNombre

  return (
    <div style={{ display: 'grid', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minHeight: '44px' }}>
        <h3 style={{ margin: 0, minWidth: 0 }}>{botonDelNombre}</h3>
        {/* Eliminar va aparte, detrás de «⋯» (DESIGN §13: sin basurero rojo suelto en la tarjeta). */}
        <button
          type="button"
          aria-label={`Más opciones de ${nombre}`}
          aria-expanded={menu}
          title="Más opciones"
          onClick={() => setMenu((m) => !m)}
          style={{
            flexShrink: 0, width: '44px', height: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0,
            borderRadius: '8px', border: menu ? '1px solid var(--border-md)' : '1px solid transparent', background: 'transparent',
            color: 'var(--text-2)', fontSize: FONT_SIZE.stat, lineHeight: 1, cursor: 'pointer', touchAction: 'manipulation',
          }}
        >
          <span aria-hidden="true">⋯</span>
        </button>
      </div>
      {menu && (
        <button
          type="button"
          aria-label={eliminar.etiqueta}
          disabled={eliminar.deshabilitado}
          onClick={() => { setMenu(false); eliminar.onEliminar() }}
          style={{ ...itemDelMenu, color: 'var(--error-fg)', cursor: eliminar.deshabilitado ? 'wait' : 'pointer', opacity: eliminar.deshabilitado ? 0.5 : 1 }}
        >
          Eliminar
        </button>
      )}
    </div>
  )
}
