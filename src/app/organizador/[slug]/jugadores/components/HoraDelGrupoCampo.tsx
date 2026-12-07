'use client'

import { useState } from 'react'
import { inputStyle } from '../styles'

interface Props {
  grupoId: string
  nombre: string
  /** La hora guardada, «HH:MM» en Chile; '' = sin hora. */
  guardada: string
  /** Guarda la hora; false = no se guardó (el campo vuelve a la guardada). */
  onGuardar: (grupoId: string, hhmm: string) => Promise<boolean>
}

/**
 * La hora de salida de un grupo, editable antes de iniciar. Se guarda al salir del campo y solo una hora completa:
 * una a medio escribir (el navegador la entrega vacía) no borra la que había. El campo siempre termina mostrando lo
 * que quedó guardado. El padre lo monta con `key` = hora guardada, así una relectura lo pone al día.
 */
export function HoraDelGrupoCampo({ grupoId, nombre, guardada, onGuardar }: Props) {
  const [valor, setValor] = useState(guardada)
  const [guardando, setGuardando] = useState(false)
  const alSalir = async () => {
    if (valor === guardada || guardando) return
    if (!valor) { setValor(guardada); return }
    setGuardando(true)
    const ok = await onGuardar(grupoId, valor)
    setGuardando(false)
    if (!ok) setValor(guardada)
  }
  return (
    <input
      type="time"
      aria-label={`Hora de salida de ${nombre}`}
      value={valor}
      disabled={guardando}
      onChange={(e) => setValor(e.target.value)}
      onBlur={alSalir}
      style={{ ...inputStyle, width: '152px', minHeight: '44px', fontVariantNumeric: 'tabular-nums', color: 'var(--text)', opacity: guardando ? 0.6 : 1 }}
    />
  )
}
