'use client'

// Envoltorio de lo que es SOLO presentación en el en vivo (GWI, tira, copa, destellos): si algo de adentro revienta,
// desaparece eso y nada más. La tabla y el marcador quedan afuera y siguen (criterios §D: un error nunca deja la
// tabla en blanco ni mal). Se avisa una vez a error-tracking para enterarnos.
//
// `respaldo`: lo que se muestra en vez de lo que falló (el Padre-Hijo envuelve la tabla con sus transiciones y, si
// fallan, muestra la misma tabla sin ellas). Sin `respaldo`, nada.

import { Component, type ReactNode } from 'react'
import { captureError } from '@/lib/error-tracking'

export class SoloPresentacion extends Component<{ children: ReactNode; nombre: string; respaldo?: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }

  static getDerivedStateFromError(): { fallo: boolean } {
    return { fallo: true }
  }

  componentDidCatch(error: unknown): void {
    void captureError(error, { context: `en-vivo:${this.props.nombre}`, level: 'warning' })
  }

  render(): ReactNode {
    return this.state.fallo ? (this.props.respaldo ?? null) : this.props.children
  }
}
