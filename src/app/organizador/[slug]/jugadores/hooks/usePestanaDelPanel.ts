'use client'

import { useCallback } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/**
 * Las pestañas del panel del organizador, en el orden en que se arma un torneo (diseño v26, 4-dic). Viven en
 * `?paso=` y no en rutas: los hooks del panel (inscritos, grupos, ciclo de vida) se montan una vez y cada pestaña
 * solo cambia qué sección se pinta.
 */
export const PESTANAS_DEL_PANEL = [
  { clave: 'preparar', etiqueta: 'Preparar' },
  { clave: 'inscritos', etiqueta: 'Inscritos' },
  { clave: 'grupos', etiqueta: 'Grupos' },
  { clave: 'en_juego', etiqueta: 'En juego' },
  { clave: 'cierre', etiqueta: 'Cierre' },
] as const

export type PestanaDelPanel = (typeof PESTANAS_DEL_PANEL)[number]['clave']

/** El parámetro de la URL que guarda la pestaña. */
export const PARAMETRO_DE_LA_PESTANA = 'paso'

const CLAVES: readonly string[] = PESTANAS_DEL_PANEL.map((p) => p.clave)

export function esPestanaDelPanel(valor: string | null | undefined): valor is PestanaDelPanel {
  return valor != null && CLAVES.includes(valor)
}

/**
 * La pestaña que abre el panel sin `?paso=`: la del trabajo que toca según el estado del torneo. Borrador → armarlo;
 * inscripciones abiertas → ver quién se inscribe; en juego → seguirlo; cerrado → el cierre. Un estado desconocido
 * abre Preparar.
 */
export function pestanaInicial(status: string | null | undefined): PestanaDelPanel {
  switch (status) {
    case 'open': return 'inscritos'
    case 'in_progress': return 'en_juego'
    case 'closed':
    case 'published':
      return 'cierre'
    default: return 'preparar'
  }
}

/** La pestaña pedida en la URL si es válida; si no, la inicial del estado. */
export function pestanaVigente(paso: string | null | undefined, status: string | null | undefined): PestanaDelPanel {
  return esPestanaDelPanel(paso) ? paso : pestanaInicial(status)
}

/**
 * La pestaña vigente y cómo cambiarla. Cambiar reemplaza la URL (no apila historial: «atrás» sale del panel, no
 * recorre pestañas) y no mueve el scroll del navegador por su cuenta.
 */
export function usePestanaDelPanel(status: string | null | undefined) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const pestana = pestanaVigente(params?.get(PARAMETRO_DE_LA_PESTANA), status)

  const irA = useCallback((destino: PestanaDelPanel) => {
    const nuevos = new URLSearchParams(params?.toString() ?? '')
    nuevos.set(PARAMETRO_DE_LA_PESTANA, destino)
    router.replace(`${pathname}?${nuevos.toString()}`, { scroll: false })
  }, [params, pathname, router])

  return { pestana, irA }
}
