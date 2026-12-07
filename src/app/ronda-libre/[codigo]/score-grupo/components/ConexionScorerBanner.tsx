'use client'

import type { ConexionScorer } from '../hooks/useRondaGrupoData'
import { avisoSesionCerrada } from '@/lib/auth/aviso-sesion-cerrada'
import { useSyncExternalStore } from 'react'
import { useAnunciarAvisoDeSesion, useAnunciarConexionPropia } from '@/lib/auth/aviso-sesion-en-pantalla'

/**
 * Aviso del scorer cuando el servidor no tiene los golpes al día.
 *
 * Caída del 04-oct-2026 (torneo Los Leones): el marcador no sabía si sus golpes
 * estaban a salvo y la app lo sacaba de la ronda. Ahora el scorer sigue anotando
 * en el teléfono y este aviso dice exactamente eso, en una línea, sin bloquear.
 * Devuelve null si todo está al día. Sin sesión, el copy es el canónico de los scorers (`avisoSesionCerrada`):
 * abierta ya sin sesión (`conexion === 'sin_sesion'`) va "Inicia sesión para guardar"; perdida en plena ronda
 * (`sesionPerdida`: un envío rebotó y el teléfono ya no la tiene), "Tu sesión se cerró".
 */
export function avisoSinSesionGrupo(codigo: string, conexion: ConexionScorer, sesionPerdida: boolean) {
  if (!sesionPerdida && conexion !== 'sin_sesion') return null
  return avisoSesionCerrada(`/ronda-libre/${codigo}/score-grupo`, { habiaSesion: sesionPerdida && conexion !== 'sin_sesion' })
}

/**
 * `eleccion`: en «Elige tu equipo» todavía no hay golpes; lo que puede estar viejo es la lista de equipos.
 */
export function textoConexionScorer(
  conexion: ConexionScorer, pendienteDeEnvio: boolean, codigo: string, sesionPerdida = false, eleccion = false,
): string | null {
  const aviso = avisoSinSesionGrupo(codigo, conexion, sesionPerdida)
  if (aviso) return `${aviso.titulo}. ${aviso.detalle}`
  if (eleccion && conexion === 'sin_conexion') {
    return 'Sin conexión con el servidor. La lista de equipos se actualiza sola cuando vuelva la señal.'
  }
  if (conexion === 'sin_conexion' || pendienteDeEnvio) {
    return 'Sin conexión con el servidor. Tus golpes quedan guardados en este teléfono y se envían solos.'
  }
  return null
}

export function ConexionScorerBanner({
  conexion,
  pendienteDeEnvio,
  codigo,
  sesionPerdida = false,
  eleccion = false,
}: {
  conexion: ConexionScorer
  pendienteDeEnvio: boolean
  codigo: string
  sesionPerdida?: boolean
  /**
   * En «Elige tu equipo»: el aviso habla de la lista de equipos, no de golpes, y va como tarjeta (radio y borde
   * completo) dentro del contenido con margen; en el scorer es una franja a todo el ancho SOBRE la barra de abajo
   * (Anterior / Siguiente): así, al aparecer, no desplaza los + / − del hoyo.
   */
  eleccion?: boolean
}) {
  // Sin red en el teléfono cuenta como «sin conexión» aunque todavía no haya fallado un envío: en el scorer este es
  // el único aviso de conexión (el banner global se calla, ver abajo).
  const sinRed = useSinRed()
  const conexionVista: ConexionScorer = sinRed && conexion === 'ok' ? 'sin_conexion' : conexion
  const sinSesion = avisoSinSesionGrupo(codigo, conexion, sesionPerdida)
  // Sin sesión Y sin red: se dice también «Sin conexión» (el global ya no lo dice) y no se ofrece «Iniciar sesión»,
  // que sin red abre la página de error del navegador y saca al anotador del scorer (Fable #1000 v2 P2-2).
  const base = textoConexionScorer(conexionVista, pendienteDeEnvio, codigo, sesionPerdida, eleccion)
  const texto = sinSesion && sinRed
    ? `Sin conexión. ${sinSesion.titulo}: cuando vuelva la señal, inicia sesión y tus golpes se suben solos.`
    : base
  const conBotonDeSesion = !!sinSesion && !sinRed
  // Sin sesión, el banner global no promete "Sincronizando…" encima del encabezado.
  useAnunciarAvisoDeSesion(!!sinSesion)
  // La conexión la avisa esta franja: el banner global, fijo arriba, tapaba el encabezado del hoyo y repetía «Sin
  // conexión» con otro texto (Fable #1000). También en «Elige tu equipo», donde quedaban dos avisos (v2 P2-3).
  useAnunciarConexionPropia(true)
  if (!texto) return null
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex', alignItems: 'center', gap: '10px',
        padding: '8px 14px', minHeight: '44px', flexShrink: 0,
        background: 'var(--status-warn-bg)',
        ...(eleccion
          ? { border: '1px solid var(--status-warn-border)', borderRadius: '12px' }
          : { borderTop: '1px solid var(--status-warn-border)' }),
        color: 'var(--text)', fontSize: '14px', lineHeight: 1.35,
      }}
    >
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--status-warn-fg)', flexShrink: 0 }} />
      <span style={{ flex: 1 }}>{texto}</span>
      {sinSesion && conBotonDeSesion && (
        <a
          href={sinSesion.href}
          style={{
            minHeight: '44px', display: 'inline-flex', alignItems: 'center',
            padding: '0 14px', borderRadius: '10px', flexShrink: 0,
            background: 'var(--brand)', color: 'var(--brand-dark)',
            fontWeight: 700, fontSize: '14px', textDecoration: 'none',
          }}
        >
          {sinSesion.cta}
        </a>
      )}
    </div>
  )
}

function suscribirRed(oyente: () => void) {
  window.addEventListener('online', oyente)
  window.addEventListener('offline', oyente)
  return () => {
    window.removeEventListener('online', oyente)
    window.removeEventListener('offline', oyente)
  }
}

/** El teléfono dice que no tiene red (`navigator.onLine`); en el servidor, nunca. */
function useSinRed(): boolean {
  return useSyncExternalStore(suscribirRed, () => !navigator.onLine, () => false)
}
