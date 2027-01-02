'use client'

import { AlertTriangle } from '@/components/icons'
import type { EstadoDeCancha } from '../../hooks/useSetupDeCancha'
import { CARGANDO_LA_CANCHA, TEES_SIN_CARGAR } from '../../hooks/bloqueo-de-nueva-ronda'
import { BotonReintentar } from '../BotonReintentar'
import { avisoQueFalta, avisoQueFrena } from '../estilos'

/** Lo que hay que saber de la cancha elegida: que sus tees no cargaron (con «Reintentar») o que sus datos son parciales. */
export function AvisosDeLaCancha({ setup }: { setup: Pick<EstadoDeCancha, 'error' | 'details' | 'reintentar' | 'reintentando'> }) {
  return (
    <>
      {(setup.error || setup.reintentando) && (
        // Sin los tees de la cancha no hay HCP ni tee que elegir: la ronda no sigue hasta cargarlos. Mientras reintenta conserva
        // su lugar: si se fuera, lo de abajo subiría y un segundo toque caería en los hoyos.
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div role="alert" style={{ ...(setup.error ? avisoQueFrena : avisoQueFalta), fontWeight: 600 }}>
            {setup.error ? `${TEES_SIN_CARGAR.titulo}.` : CARGANDO_LA_CANCHA.titulo}
          </div>
          <BotonReintentar onReintentar={setup.reintentar} apagado={!setup.error} />
        </div>
      )}
      <AvisoDeDatosParciales details={setup.details} />
    </>
  )
}

/** Solo lo de los datos parciales: en la pantalla de siempre, que los tees no cargaron lo dice su pie, que siempre se ve. */
export function AvisoDeDatosParciales({ details }: Pick<EstadoDeCancha, 'details'>) {
  return !details || details.has_holes ? null : <NotaDeDatosParciales />
}

/** La cancha no publica todo lo que hace falta: no tiene sus hoyos, o no tiene tees para quien juega. */
export function NotaDeDatosParciales() {
  return (
    <div role="note" style={{ ...avisoQueFalta, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}>
      <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--status-warn-fg)' }} />
      Datos parciales: el scoring puede no ser exacto.
    </div>
  )
}
