'use client'

import { useEffect, useState, type RefObject } from 'react'
import { useMovimientoReducido } from '@/hooks/en-vivo/useMovimientoReducido'
import { GUION, pasoDelScroll, type Paso } from './guion'

/**
 * El paso a la vista y el cuadro que muestra el teléfono. Cada vez que se entra a un paso, parte de nuevo (`vez`). Con
 * movimiento reducido, cada paso muestra directo cómo termina.
 */
export function useGuion(relato: RefObject<HTMLElement | null>): { paso: Paso; cuadro: number; vez: number } {
  const reducido = useMovimientoReducido()
  const [lugar, setLugar] = useState<{ paso: Paso; visto: boolean }>({ paso: 0, visto: false })
  const [avance, setAvance] = useState<{ paso: Paso; cuadro: number; vez: number }>({ paso: 0, cuadro: 0, vez: 0 })

  useEffect(() => {
    const mirar = () => {
      if (!relato.current) return
      const ahora = pasoDelScroll(relato.current.getBoundingClientRect(), window.innerHeight)
      setLugar((antes) => (antes.paso === ahora.paso && antes.visto === ahora.visto ? antes : ahora))
    }
    mirar()
    window.addEventListener('scroll', mirar, { passive: true })
    window.addEventListener('resize', mirar)
    return () => { window.removeEventListener('scroll', mirar); window.removeEventListener('resize', mirar) }
  }, [relato])

  const { paso, visto } = lugar
  useEffect(() => {
    if (!visto || reducido) return
    const relojes = GUION[paso].map((ms, i) => setTimeout(() => setAvance((a) => ({ ...a, paso, cuadro: i + 1 })), ms))
    return () => {
      relojes.forEach(clearTimeout)
      setAvance((a) => ({ ...a, cuadro: 0, vez: a.vez + 1 }))
    }
  }, [paso, visto, reducido])

  // Recién cambiado el paso, el cuadro guardado es todavía del anterior.
  const cuadro = reducido ? GUION[paso].length : avance.paso === paso ? avance.cuadro : 0
  return { paso, cuadro, vez: avance.vez }
}
