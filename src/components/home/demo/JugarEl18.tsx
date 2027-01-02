'use client'

import { usePostHog } from 'posthog-js/react'
import { ANCLA_DE_LA_DEMO, pedirJugar } from './pedido-de-jugar'

/** Parte la demo del teléfono y lo deja a la vista. */
export function JugarEl18({ className, children }: { className: string; children: React.ReactNode }) {
  const posthog = usePostHog()
  return (
    <a
      href={`#${ANCLA_DE_LA_DEMO}`}
      className={className}
      onClick={(e) => {
        posthog?.capture('home_cta_click', { location: 'hero', target: 'jugar_18' })
        if (pedirJugar()) e.preventDefault()
      }}
    >
      {children}
    </a>
  )
}
