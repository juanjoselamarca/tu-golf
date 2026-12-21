'use client'

import { useCallback, useState } from 'react'
import { useNavegarDelMotor, type NavegarDelMotor } from './navegar-del-motor'
import { createClient } from '@/lib/supabase'
import { haptic } from '@/lib/ronda/helpers'
import { addToast } from '@/hooks/useToast'
import { liberarEquipoDeRonda, reclamarEquipoDeRonda, MENSAJE_DEJAR_CON_PENDIENTES } from '@/lib/data/ronda-libre-anotador'
import { releerConPlazo } from './releer-con-plazo'

/**
 * Un celular por equipo: reclamar un equipo (`ElegirEquipo`), liberarlo (franja de equipos de otro celular, solo el
 * creador) o dejar el propio (`DejarEsteEquipo`, quien anota sin ser el creador; la misma RPC `liberar_equipo_de_ronda`
 * acepta al propio anotador). Tras cualquier respuesta la pantalla relee quién anota qué (`recargar`): el servidor manda.
 *  - `enCurso`: el equipo cuyo pedido está en vuelo (un segundo toque no dispara otro).
 *  - `aviso`: el mensaje del último intento que no resultó, junto al equipo que lo produjo.
 */
export function useAnotadorDeEquipo({ codigo, recargar, recargarTrasDejarEquipo, navegar: navegarInyectado }: {
  navegar?: NavegarDelMotor
  codigo: string
  recargar: () => Promise<void>
  /** Tras dejar el equipo propio: vuelve a «Elige tu equipo» sin el aviso «Ya no anotas» (`useRondaGrupoData`). */
  recargarTrasDejarEquipo: () => Promise<void>
}) {
  const navegar = useNavegarDelMotor(navegarInyectado)
  const [enCurso, setEnCurso] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ equipoId: string; mensaje: string } | null>(null)

  const reclamar = useCallback(async (equipoId: string) => {
    if (enCurso) return
    haptic(30)
    setEnCurso(equipoId)
    setAviso(null)
    // try/finally: si la RPC o la relectura lanzan, la tarjeta no queda congelada (`tarjetaCongelada`) para siempre.
    try {
      const r = await reclamarEquipoDeRonda(createClient(), codigo, equipoId)
      if (r.estado === 'error' && r.ronda === 'cerrada') {
        navegar(`/ronda-libre/${codigo}`, { motivo: 'equipo', reemplazar: true })
        return
      }
      // ok / ya_tienes_equipo: al releer, el scorer abre en su equipo. tomado / error: queda el aviso y la lista al día.
      const fallo = r.estado === 'tomado' || r.estado === 'error'
      if (fallo) setAviso({ equipoId, mensaje: r.mensaje })
      await releerConPlazo(recargar, { avisarDemora: !fallo })
    } finally {
      setEnCurso(null)
    }
  }, [codigo, enCurso, recargar, navegar])

  /** `alLiberar`: corre solo si el servidor liberó el equipo, antes de releer (con un error, el equipo sigue del otro). */
  const liberar = useCallback(async (equipoId: string, nombreEquipo: string, alLiberar?: () => void) => {
    if (enCurso) return
    haptic(30)
    setEnCurso(equipoId)
    try {
      const r = await liberarEquipoDeRonda(createClient(), codigo, equipoId)
      if (r.estado === 'ok') { alLiberar?.(); addToast({ type: 'success', title: `${nombreEquipo} queda en tu celular`, duration: 4000 }) }
      else addToast({ type: 'error', title: r.mensaje, duration: 6000 })
      await releerConPlazo(recargar, { avisarDemora: r.estado === 'ok' })
    } finally {
      setEnCurso(null)
    }
  }, [codigo, enCurso, recargar])

  /**
   * Suelta el equipo de este celular. Antes sube lo anotado (`subirPendientes` → false si algo quedó en el teléfono):
   * después de soltarlo el servidor ya no acepta golpes de este celular para ese equipo, y se perderían.
   */
  const dejar = useCallback(async (equipoId: string, nombreEquipo: string, subirPendientes: () => Promise<boolean>) => {
    if (enCurso) return
    haptic(30)
    setEnCurso(equipoId)
    try {
      if (!(await subirPendientes())) {
        addToast({ type: 'error', title: MENSAJE_DEJAR_CON_PENDIENTES, duration: 6000 })
        return
      }
      const r = await liberarEquipoDeRonda(createClient(), codigo, equipoId)
      if (r.estado !== 'ok') {
        addToast({ type: 'error', title: r.mensaje, duration: 6000 })
        return
      }
      addToast({ type: 'success', title: `Dejaste ${nombreEquipo}`, duration: 4000 })
      await releerConPlazo(recargarTrasDejarEquipo)
    } finally {
      setEnCurso(null)
    }
  }, [codigo, enCurso, recargarTrasDejarEquipo])

  return { reclamar, liberar, dejar, enCurso, aviso }
}
