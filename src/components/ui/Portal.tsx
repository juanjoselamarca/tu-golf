'use client'

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Portal canónico a `document.body` (fuente única: no re-implementar
 * `createPortal` + `mounted` a mano en cada modal).
 *
 * Para qué: todo overlay `position: fixed` (sheet, modal, toast) debe anclarse
 * al VIEWPORT. Si un ancestro tiene `transform`, `filter`, `perspective`,
 * `contain` o `will-change: transform`, ese ancestro pasa a ser el containing
 * block del `fixed` y el sheet con `bottom: 0` se ancla al fondo de la página
 * en vez de la pantalla (incidente 02-oct-2026: `main { animation: pageIn
 * ... forwards }` dejaba un transform permanente). Montando en `body` el
 * overlay queda fuera de cualquier ancestro así, hoy y a futuro.
 *
 * SSR / hidratación: en el servidor y durante la hidratación no renderiza nada
 * (no existe `document`); en el cliente monta en el mismo commit que el resto
 * cuando el overlay se abre después de hidratar (caso normal de un modal), sin
 * frame vacío. Los eventos de React siguen burbujeando por el árbol de React,
 * no por el DOM, así que `onClick` del padre y el contexto siguen funcionando.
 *
 * El tema (`data-theme`) vive en `<html>`, así que el contenido portaleado
 * hereda los tokens igual que antes.
 */
/**
 * Escala de z-index de overlays montados en body (fuente única: no copiar
 * 240/250 a mano). Por encima de la barra inferior (Navbar, z 99) y del
 * FAB; por debajo de los toasts (ShareToast, z 260).
 */
export const Z_OVERLAY_BACKDROP = 240
export const Z_OVERLAY = 250

const noopSubscribe = () => () => {}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

/**
 * Adónde van los overlays de un pedazo de app que se muestra dentro de otra página (el teléfono de la portada): a ese
 * pedazo, no a la pantalla entera. Ese elemento tiene que ser el containing block de un `fixed` (`contain: layout`).
 */
export const DestinoDelPortal = createContext<HTMLElement | null>(null)

/** `destino`: un hueco de la misma página en vez de `body` (contenido que se dibuja en otra parte, no un overlay). */
export function Portal({ children, destino }: { children: ReactNode; destino?: HTMLElement }) {
  const delContexto = useContext(DestinoDelPortal)
  const canPortal = useSyncExternalStore(noopSubscribe, getClientSnapshot, getServerSnapshot)
  if (!canPortal) return null
  return createPortal(children, destino ?? delContexto ?? document.body)
}
