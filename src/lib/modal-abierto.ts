/**
 * src/lib/modal-abierto.ts
 *
 * FUENTE ÚNICA de «hay un modal abierto en pantalla». Un modal es un diálogo con `aria-modal="true"` (`BottomSheet`,
 * los diálogos de confirmación): mientras está, lo que va encima del resto (avisos, el aviso de notificaciones) tiene
 * que acomodarse a él. La usa la capa de avisos (`useToast`). `PushPermissionPrompt` tiene hoy su propia copia del
 * selector: debe pasar a importar esta (follow-up de #1011).
 */

/** Diálogo o diálogo de alerta modal. */
export const SELECTOR_MODAL_ABIERTO = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'

export function hayModalAbierto(): boolean {
  return typeof document !== 'undefined' && document.querySelector(SELECTOR_MODAL_ABIERTO) != null
}
