'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { PARAMETRO_PESTANA_DEL_PANEL } from '@/golf/torneo/entrada-del-evento'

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
export const PARAMETRO_DE_LA_PESTANA = PARAMETRO_PESTANA_DEL_PANEL

const CLAVES: readonly string[] = PESTANAS_DEL_PANEL.map((p) => p.clave)

export function esPestanaDelPanel(valor: string | null | undefined): valor is PestanaDelPanel {
  return valor != null && CLAVES.includes(valor)
}

/**
 * La pestaña que abre el panel sin `?paso=`: la del trabajo que toca según el estado del torneo. Antes de iniciar
 * (borrador o inscripciones abiertas) → Preparar, el panel v4 con lo que falta para jugar; en juego → seguirlo;
 * cerrado → el cierre. Un estado desconocido abre Preparar.
 */
export function pestanaInicial(status: string | null | undefined): PestanaDelPanel {
  switch (status) {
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
 *
 * Con `window.history.replaceState`, no con `router.replace`: Next lo integra a `useSearchParams` sin ir al servidor.
 * `router.replace` volvía a correr la página (sesión, torneo e inscritos: 3 consultas por toque) y la pestaña no
 * cambiaba hasta que llegaba la respuesta: en cancha con mala señal, el toque parecía no hacer nada.
 */
export function usePestanaDelPanel(status: string | null | undefined) {
  const params = useSearchParams()
  const pestana = pestanaVigente(params?.get(PARAMETRO_DE_LA_PESTANA), status)

  const irA = useCallback((destino: PestanaDelPanel) => {
    // Se lee la URL del momento (no la del render): otro cambio de parámetros entre medio no se pisa.
    const nuevos = new URLSearchParams(window.location.search)
    nuevos.set(PARAMETRO_DE_LA_PESTANA, destino)
    // Estado null, como en la guía de Next: él copia su estado interno. Pasarle `window.history.state` (que trae su
    // marca `__NA`) le hace creer que la llamada es suya y NO actualiza `useSearchParams`: la pestaña no cambiaba.
    window.history.replaceState(null, '', `${window.location.pathname}?${nuevos.toString()}`)
  }, [])

  return { pestana, irA }
}
