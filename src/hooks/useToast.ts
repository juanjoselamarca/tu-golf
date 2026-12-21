'use client'

import { useEffect, useState } from 'react'
import { Toast, type ToastType } from '@/components/ui/Toast'
import { createElement } from 'react'
import { hayModalAbierto } from '@/lib/modal-abierto'

// ── Module-level store (singleton, no context needed) ──────────────────────

export interface ToastItem {
  id:       string
  type:     ToastType
  title:    string
  message?: string
  duration?: number
}

/**
 * Cuántos avisos se ven a la vez. Crear cuatro equipos seguidos apilaba cuatro avisos que tapaban la pestaña
 * (ensayo LB Open, 7-dic): pasado el tope se va el más viejo que NO sea un error (un error dice algo que no se
 * guardó: no lo saca un «Equipo creado»); un error solo sale si todos los visibles lo son.
 */
export const MAX_TOASTS_VISIBLES = 3

let _toasts: ToastItem[] = []
const _listeners = new Set<() => void>()

function _notify() {
  _listeners.forEach((fn) => fn())
}

const mismoAviso = (a: Omit<ToastItem, 'id'>, b: Omit<ToastItem, 'id'>) =>
  a.type === b.type && a.title === b.title && (a.message ?? '') === (b.message ?? '')

export function addToast(toast: Omit<ToastItem, 'id'>) {
  const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  // El mismo aviso repetido (dos «Equipo creado») no se apila: el nuevo reemplaza al anterior y su tiempo parte de cero.
  const otros = _toasts.filter((t) => !mismoAviso(t, toast))
  const lista = [...otros, { ...toast, id }]
  // La víctima se busca solo entre los anteriores: el aviso recién agregado siempre se ve.
  while (lista.length > MAX_TOASTS_VISIBLES) {
    const i = lista.slice(0, -1).findIndex((t) => t.type !== 'error')
    lista.splice(i === -1 ? 0 : i, 1)
  }
  _toasts = lista
  _notify()
}

export function removeToast(id: string) {
  _toasts = _toasts.filter((t) => t.id !== id)
  _notify()
}

/** Solo tests: deja el store vacío entre casos. */
export function _reiniciarToastsParaTests() {
  _toasts = []
  _notify()
}

// ── Hook ──────────────────────────────────────────────────────────────────

// Objeto de módulo: la MISMA referencia en cada render. Quien pone `showError` en las dependencias de un
// useCallback/useEffect no puede entrar en bucle (el scorer del organizador re-consultaba la tarjeta en cada
// render porque `loadScores` dependía de un `showError` nuevo cada vez).
const TOAST_API = Object.freeze({
  showError: (title: string, message?: string, opts?: { duration?: number }) =>
    addToast({ type: 'error',   title, message, duration: opts?.duration ?? 5000 }),

  showSuccess: (title: string, message?: string, opts?: { duration?: number }) =>
    addToast({ type: 'success', title, message, duration: opts?.duration ?? 4000 }),

  showWarning: (title: string, message?: string, opts?: { duration?: number }) =>
    addToast({ type: 'warning', title, message, duration: opts?.duration ?? 5000 }),

  showInfo: (title: string, message?: string, opts?: { duration?: number }) =>
    addToast({ type: 'info',    title, message, duration: opts?.duration ?? 5000 }),
})

export function useToast() {
  return TOAST_API
}

// ── ToastContainer ────────────────────────────────────────────────────────
// Rendered once in layout.tsx — listens to the store and renders all active toasts.

/**
 * Variable CSS (en `<html>`) con la distancia desde abajo que deja libre una barra fija de la página (la barra de
 * acciones del panel del organizador la publica con su alto medido). Sin ella, los avisos quedan sobre la nav.
 */
export const VAR_AVISOS_SOBRE_BARRA = '--avisos-sobre-barra'

// Con una hoja o diálogo modal abierto (`hayModalAbierto`, src/lib/modal-abierto.ts) sus campos llegan hasta abajo y
// el aviso, abajo, quedaba encima del Índice y el Equipo de «Agregar jugador» (ensayo LB Open, 7-dic): va arriba.

/** Posición de la capa de avisos: abajo (sobre la barra de navegación) o arriba si hay un modal abierto. */
function estiloDeLaCapa(arriba: boolean): Record<string, string | number> {
  return {
    position:      'fixed',
    ...(arriba
      ? { top: 'calc(env(safe-area-inset-top, 0px) + 8px)' }
      // Despega de la barra de navegación inferior (mobile): su alto (--bottom-nav-height, safe-area incluido) + 32 px
      // por el botón central JUGAR que sobresale. Sin barra (evento, en vivo, organizador), 32 px sobre el safe-area.
      // Con una barra fija más alta en la página (`VAR_AVISOS_SOBRE_BARRA`), por encima de ella.
      : { bottom: `max(calc(32px + max(var(--bottom-nav-height), env(safe-area-inset-bottom, 0px))), var(${VAR_AVISOS_SOBRE_BARRA}, 0px))` }),
    left:          '50%',
    transform:     'translateX(-50%)',
    width:         '100%',
    maxWidth:      '420px',
    padding:       '0 16px',
    zIndex:        9999,
    display:       'flex',
    flexDirection: 'column',
    alignItems:    'center',
    gap:           '8px',
    // La capa no recibe toques: lo de debajo sigue tocable. Tampoco el cuerpo del aviso (`Toast`): solo su «×».
    pointerEvents: 'none',
  }
}

export function ToastContainer() {
  const [estado, setEstado] = useState<{ toasts: ToastItem[]; arriba: boolean }>({ toasts: [], arriba: false })

  useEffect(() => {
    const update = () => setEstado({ toasts: [..._toasts], arriba: hayModalAbierto() })
    _listeners.add(update)
    return () => { _listeners.delete(update) }
  }, [])

  const { toasts, arriba } = estado
  const hayAvisos = toasts.length > 0

  // La hoja se puede abrir con el aviso ya en pantalla (inscribes uno, la hoja se cierra con «¡Invitado inscrito!» y
  // la vuelves a abrir para el siguiente): mientras haya avisos se mira si aparece o se va un modal. Solo entonces,
  // así no hay observador vivo el resto del tiempo.
  useEffect(() => {
    if (!hayAvisos || typeof MutationObserver === 'undefined') return
    const observador = new MutationObserver(() => {
      const ahora = hayModalAbierto()
      setEstado((e) => (e.arriba === ahora ? e : { ...e, arriba: ahora }))
    })
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] })
    return () => observador.disconnect()
  }, [hayAvisos])

  if (!hayAvisos) return null

  return createElement(
    'div',
    {
      style: estiloDeLaCapa(arriba),
      // Arriba lleva otra clase: las reglas de `.toast-container` en globals.css (bajarlo sobre la barra) la
      // devolverían abajo con `!important`.
      className: arriba ? 'toast-container-arriba' : 'toast-container',
      'data-posicion': arriba ? 'arriba' : 'abajo',
    },
    ...toasts.map((t) =>
      createElement(Toast, {
        key:      t.id,
        type:     t.type,
        title:    t.title,
        message:  t.message,
        duration: t.duration,
        onClose:  () => removeToast(t.id),
        // Arriba, sobre un modal, el aviso no se toca en absoluto (sin «×»): las hojas y diálogos tienen su cierre
        // arriba a la derecha y el «×» del aviso podía caer encima. Se va solo; uno sin tiempo (duration 0) se
        // cierra cuando el modal se va y el aviso vuelve abajo con su «×».
        cerrable: !arriba,
      })
    )
  )
}
