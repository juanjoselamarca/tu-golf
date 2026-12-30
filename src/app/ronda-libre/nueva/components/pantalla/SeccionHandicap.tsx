'use client'

import { ProBadge } from '@/components/billing/ProBadge'
import type { ModoJuego } from '@/golf/core/rules'
import { planesUrl } from '@/lib/planes-url'
import { OpcionesEnFila } from './OpcionesEnFila'
import { Seccion } from './Seccion'

interface Props {
  /** Modo EFECTIVO (ya pasado por formato y plan): el que se ve elegido. */
  modo: ModoJuego
  onModo: (m: ModoJuego) => void
  /** El neto de este formato pide plan Pro (`modoPermitidoPorPlan`): se ve, y tocarlo lleva a los planes. */
  netoBloqueado: boolean
}

/** Neto o gross. El neto bloqueado por plan se ve con su insignia Pro y su «Volver» trae de vuelta a armar la ronda. */
export function SeccionHandicap({ modo, onModo, netoBloqueado }: Props) {
  return (
    <Seccion id="nueva-ronda-handicap" titulo="Hándicap">
      <OpcionesEnFila<ModoJuego>
        tituloId="nueva-ronda-handicap"
        opciones={[
          netoBloqueado
            ? { valor: 'neto', texto: 'Neto', detalle: 'Requiere plan Pro', deshabilitada: true, marca: <ProBadge tier="pro" variant="filled" /> }
            : { valor: 'neto', texto: 'Neto', detalle: 'con hándicap' },
          { valor: 'gross', texto: 'Gross', detalle: 'golpes reales' },
        ]}
        valor={modo}
        onElegir={onModo}
        onDeshabilitada={() => { window.location.href = planesUrl('/ronda-libre/nueva') }}
      />
    </Seccion>
  )
}
