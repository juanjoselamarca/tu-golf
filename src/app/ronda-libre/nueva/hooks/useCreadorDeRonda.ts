'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import {
  fetchPerfilCreador,
  fetchRondasRecientes,
  fetchYaCreoUnaRonda,
  type RondaReciente,
} from '@/lib/data/ronda-libre-nueva'
import { loginUrl } from '@/lib/auth/login-url'
import { rutaDeNuevaRonda } from './ruta-de-nueva-ronda'

/** Clave de la última cancha jugada, para precargarla en la próxima ronda. */
const CLAVE_ULTIMA_CANCHA = 'gp_last_course'

/**
 * Rondas que se leen para recordar a los invitados de siempre (`sugerenciasDeJugador`) y ordenarlos por frecuencia
 * («Has jugado con», `jugadoresFrecuentes`). «Repetir» muestra solo las primeras (`RONDAS_PARA_REPETIR`).
 */
const RONDAS_PARA_RECORDAR = 30
/** Lo máximo que la pantalla espera la sesión, el perfil y las rondas recientes antes de quedar usable. */
export const PLAZO_PARA_CARGAR_MS = 5000

export interface UltimaCancha {
  id: string
  nombre: string
}

export interface CreadorDeRonda {
  userId: string | null
  nombre: string
  indice: number | null
  /** `profiles.genero` del creador (null mientras carga o si no lo dice). */
  genero: string | null
  setIndice: (indice: number | null) => void
  rondasRecientes: RondaReciente[]
  /** Las rondas recientes se leyeron (aunque no tenga ninguna). `false` = todavía no llegan, o la lectura falló. */
  rondasLeidas: boolean
  /** Ya creó alguna ronda libre, en cualquier estado. `null` = todavía no se sabe, o la lectura falló. No retrasa `cargado`. */
  yaCreoUnaRonda: boolean | null
  /** Cancha de la ronda anterior, si el navegador la recuerda. */
  ultimaCancha: UltimaCancha | null
  /**
   * Ya se intentó leer todo (perfil, cancha recordada y últimas rondas), haya resultado o no. La pantalla espera esto
   * para decidir con qué abre: la cancha recordada llega antes que las rondas, y decidir con ella sola perdía la última
   * ronda de casi todos.
   */
  cargado: boolean
}

/**
 * Guarda la cancha elegida para precargarla la próxima vez.
 *
 * Sin `id` no se guarda: una cancha escrita a mano que no está en el catálogo
 * no tiene par ni ratings, y precargarla dejaría la próxima ronda sin handicap
 * sin que el usuario entienda por qué.
 */
export function recordarUltimaCancha(cancha: { id: string | null; nombre: string }): void {
  if (!cancha.id) return
  try {
    localStorage.setItem(CLAVE_ULTIMA_CANCHA, JSON.stringify(cancha))
  } catch {
    // Safari en modo privado tira al escribir. Perder la preferencia no puede
    // romper la creación de la ronda.
  }
}

function leerUltimaCancha(): UltimaCancha | null {
  try {
    const guardado = localStorage.getItem(CLAVE_ULTIMA_CANCHA)
    if (!guardado) return null
    const { id, nombre } = JSON.parse(guardado)
    return id && nombre ? { id, nombre } : null
  } catch {
    return null
  }
}

/**
 * Quién crea la ronda: sesión, perfil, sus últimas rondas y la cancha que venía
 * usando. Manda al login si no hay sesión.
 */
export function useCreadorDeRonda(): CreadorDeRonda {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [nombre, setNombre] = useState('')
  const [indice, setIndice] = useState<number | null>(null)
  const [genero, setGenero] = useState<string | null>(null)
  const [rondasRecientes, setRondasRecientes] = useState<RondaReciente[]>([])
  const [ultimaCancha, setUltimaCancha] = useState<UltimaCancha | null>(null)
  const [rondasLeidas, setRondasLeidas] = useState(false)
  const [yaCreoUnaRonda, setYaCreoUnaRonda] = useState<boolean | null>(null)
  const [cargado, setCargado] = useState(false)

  useEffect(() => {
    let cancelado = false
    // Con mala señal en la cancha, una lectura puede no volver nunca: pasado el plazo la pantalla queda usable igual
    // (se elige la cancha a mano). Lo que llegue después se muestra; solo la precarga de la última ronda no espera.
    const plazo = setTimeout(() => { if (!cancelado) setCargado(true) }, PLAZO_PARA_CARGAR_MS)

    const cargar = async () => {
      const supabase = createClient()

      // getUser() valida el JWT server-side y refresca si expiró. En desktop
      // con el computador recién abierto, el token suele estar vencido (~1h).
      // El middleware deja pasar con getSession() (lee cookie local, sin red),
      // pero getUser() acá puede fallar si la red todavía no está lista o el
      // refresh falla. Antes, esa falla mandaba al login sin reintentar.
      let user = null
      const { data } = await supabase.auth.getUser()
      user = data.user

      if (!user) {
        // Retry: en desktop recién abierto, la primera llamada puede fallar
        // porque la red todavía no está 100% lista. Un segundo intento tras
        // un breve delay resuelve la mayoría de esos casos.
        await new Promise(r => setTimeout(r, 1500))
        const retry = await supabase.auth.getUser()
        user = retry.data.user
      }

      if (!user) {
        // Último recurso: si getUser() falló pero hay sesión local (como
        // hizo el middleware para dejarnos pasar), usamos esa sesión.
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.user) {
          user = session.user
        }
      }

      if (!user) {
        router.push(loginUrl(rutaDeNuevaRonda()))
        return
      }
      if (cancelado) return
      setUserId(user.id)
      const creadorId = user.id
      // Sin esperarla: la pantalla no depende de esto para quedar usable.
      fetchYaCreoUnaRonda(creadorId)
        .then(ya => { if (!cancelado) setYaCreoUnaRonda(ya) })
        .catch(err => captureError(err, { context: 'ronda-libre.nueva.ya-creo-una-ronda', userId: creadorId }))

      // TODO(nombre-sin-correo): no usar la parte local del correo como nombre del creador en la ronda (Fable PR A
      // scramble 25-nov: reaparece en el encabezado del scorer). Cambio de copy/producto: va en su propio PR.
      const fallback = user.user_metadata?.name || user.email?.split('@')[0] || 'Jugador'
      const perfil = await fetchPerfilCreador(user.id, fallback)
      if (cancelado) return
      setNombre(perfil.nombre)
      setIndice(perfil.indice)
      setGenero(perfil.genero)
      setUltimaCancha(leerUltimaCancha())

      // Las rondas recientes son un atajo, no un requisito: si fallan, la
      // pantalla tiene que quedar utilizable igual.
      try {
        const recientes = await fetchRondasRecientes(user.id, RONDAS_PARA_RECORDAR)
        // `null` = la lectura falló (ya quedó reportada): queda sin leer, no como «no tiene rondas».
        if (!cancelado && recientes) { setRondasRecientes(recientes); setRondasLeidas(true) }
      } catch (err) {
        captureError(err, { context: 'ronda-libre.nueva.rondas-recientes', userId: user.id })
      }
      if (!cancelado) setCargado(true)
    }

    cargar().catch(err => {
      captureError(err, { context: 'ronda-libre.nueva.creador' })
      // Sin perfil la pantalla igual tiene que quedar usable: se elige la cancha a mano.
      if (!cancelado) setCargado(true)
    })

    return () => { cancelado = true; clearTimeout(plazo) }
  }, [router])

  return { userId, nombre, indice, genero, setIndice, rondasRecientes, rondasLeidas, yaCreoUnaRonda, ultimaCancha, cargado }
}
