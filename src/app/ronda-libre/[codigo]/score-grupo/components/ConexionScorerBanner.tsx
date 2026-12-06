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
  const texto = textoConexionScorer(conexionVista, pendienteDeEnvio, codigo, sesionPerdida, eleccion)
  const sinSesion = avisoSinSesionGrupo(codigo, conexion, sesionPerdida)
  // Sin sesión, el banner global no promete "Sincronizando…" encima del encabezado.
  useAnunciarAvisoDeSesion(!!sinSesion)
  // En el scorer la conexión la avisa esta franja (abajo): el banner global, fijo arriba, tapaba el encabezado del
  // hoyo y repetía «Sin conexión» con otro texto (Fable #1000). En «Elige tu equipo» no hay hoyo que tapar.
  useAnunciarConexionPropia(!eleccion)
  if (!texto) return null
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex', alignItems: 'center', gap: '10px',
        padding: '8px 14px', minHeight: '44px', flexShrink: 0,
        background: 'rgba(217, 119, 6, 0.14)',
        ...(eleccion
          ? { border: '1px solid rgba(217, 119, 6, 0.45)', borderRadius: '12px' }
          : { borderTop: '1px solid rgba(217, 119, 6, 0.45)' }),
        color: 'var(--text)', fontSize: '14px', lineHeight: 1.35,
      }}
    >
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706', flexShrink: 0 }} />
      <span style={{ flex: 1 }}>{texto}</span>
      {sinSesion && (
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
