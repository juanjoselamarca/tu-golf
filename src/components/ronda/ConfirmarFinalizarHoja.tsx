'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { HojaDelScorer, estiloBotonDeHoja } from './HojaDelScorer'

interface ConfirmarFinalizarHojaProps {
  /** La pregunta: `textoConfirmarFinalizar` (hoyos que se marcan como par, o tarjeta completa). */
  titulo: string
  /** Texto bajo la pregunta (opcional): qué pasa si se confirma. */
  detalle?: string
  /** Botón de confirmar; por defecto "Finalizar". La misma hoja confirma el retiro de un jugador en la Timba. */
  textoConfirmar?: string
  /** Botón de cancelar; por defecto "Cancelar". */
  textoCancelar?: string
  /**
   * Confirmar es irreversible y fuera de lo normal (cerrar un cruce sin terminar, Fable v2 P2-6): volver queda como el
   * botón principal y arriba (y con el foco), y confirmar abajo, sin dorado y con texto de error sobrio.
   */
  conCuidado?: boolean
  /** Algo para elegir antes de confirmar (el retiro elige desde qué hoyo), entre el detalle y los botones. */
  children?: ReactNode
  onConfirmar: () => void
  onCancelar: () => void
}

/**
 * Confirmación de los scorers (finalizar la ronda, retirar a un jugador, compartir). Queda abierta hasta
 * que la persona decide: antes "Finalizar" era el mismo botón armado por 5 segundos, y quien se distraía
 * entre hoyos volvía a verlo desarmado sin saber si la ronda se había cerrado.
 *
 * Los botones no reciben toques durante los primeros 400 ms (lo hace `HojaDelScorer`): según lo alta que esté
 * la barra (sube si debajo está "Descartar ronda"), el segundo toque de un doble toque caía justo en confirmar
 * y cerraba la ronda.
 */
export function ConfirmarFinalizarHoja({
  titulo, detalle, textoConfirmar = 'Finalizar', textoCancelar = 'Cancelar', conCuidado = false, children, onConfirmar, onCancelar,
}: ConfirmarFinalizarHojaProps) {
  const confirmarRef = useRef<HTMLButtonElement>(null)
  const volverRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { (conCuidado ? volverRef : confirmarRef).current?.focus() }, [conCuidado])

  if (conCuidado) {
    return (
      <HojaDelScorer titulo={titulo} detalle={detalle} onCerrar={onCancelar} fondoTestId="confirmar-finalizar-fondo">
        {children}
        <button ref={volverRef} onClick={onCancelar} style={estiloBotonDeHoja(true)}>
          {textoCancelar}
        </button>
        <button ref={confirmarRef} onClick={onConfirmar} style={{ ...estiloBotonDeHoja(false), color: 'var(--error-fg)' }}>
          {textoConfirmar}
        </button>
      </HojaDelScorer>
    )
  }

  return (
    <HojaDelScorer titulo={titulo} detalle={detalle} onCerrar={onCancelar} fondoTestId="confirmar-finalizar-fondo">
      {children}
      <button
        ref={confirmarRef}
        onClick={onConfirmar}
        style={estiloBotonDeHoja(true)}
      >
        {textoConfirmar}
      </button>
      <button onClick={onCancelar} style={estiloBotonDeHoja(false)}>
        {textoCancelar}
      </button>
    </HojaDelScorer>
  )
}
