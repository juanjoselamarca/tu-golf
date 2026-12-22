/**
 * Constantes de negocio de Golfers+
 * Centralizadas para evitar valores hardcodeados en múltiples archivos.
 * Usar env vars cuando estén disponibles, con fallback a defaults.
 */

// Contacto y soporte
export const WHATSAPP_URL = process.env.NEXT_PUBLIC_WHATSAPP_URL || 'https://wa.me/56912345678'
export const VAPID_CONTACT = process.env.VAPID_CONTACT_EMAIL || 'mailto:juanjoselamarca@gmail.com'
/** Correo de soporte que se le muestra al usuario (el mismo de /privacidad y /terminos). */
export const SOPORTE_EMAIL = 'juanjoselamarca@gmail.com'

// Marca
export const LOGO_GOLFERS = '/icon.svg'

// Avisos push (Android no muestra un SVG como ícono ni como badge). Los PNG salen de
// scripts/generar-iconos-pwa.mjs; public/sw.js repite estos valores (no puede importar) y
// src/__tests__/sw-notifications.test.ts exige que coincidan.
export const ICONO_AVISO = '/icons/icon-192.png'
/** Silueta monocroma de la barra de estado de Android: usa solo el canal alfa. */
export const BADGE_AVISO = '/icons/badge-96.png'
