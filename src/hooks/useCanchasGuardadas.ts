'use client'

// Favoritos y recientes del selector de canchas (localStorage). Los ids guardados no se revalidaban nunca: tras
// «FedeGolf manda» (LB-21) un favorito de la ficha manual de Los Leones, La Dehesa o Lomas seguía ofreciendo la ficha
// archivada, con el SI y el par viejos. Al cargar, cada entrada se lleva a su ficha vigente (`canchaCanonica`).

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { canchaCanonica, type CanchaCanonica, type CanchaVigente } from '@/lib/data/courses'
import { cleanCourseName, isDamas } from '@/components/course-selector/nombre-cancha'

/** Una cancha guardada en favoritos o recientes: las dos fichas de género de un recorrido. */
export interface CanchaGuardada {
  displayName: string
  clubName: string
  clubId: number | null
  varonesId: string | null
  damasId: string | null
  varonesParTotal: number | null
  damasParTotal: number | null
  fuente: string | null
}

export function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Silently fail
  }
}

/** Las canchas recientes del selector (localStorage). */
export const RECENTS_KEY = 'golfers_recent_courses'
const MAX_RECENTS = 3

/** La lista de recientes con `entrada` primera (sin repetir club + recorrido) y recortada. */
export function conReciente(lista: readonly CanchaGuardada[], entrada: CanchaGuardada): CanchaGuardada[] {
  const otras = lista.filter(r => r.displayName !== entrada.displayName || r.clubId !== entrada.clubId)
  return [entrada, ...otras].slice(0, MAX_RECENTS)
}

/**
 * Guarda como reciente la ficha `id` del catálogo con su hermana de género, como la arma el selector (mismo club y
 * recorrido).
 */
export function recordarCanchaReciente(
  catalogo: readonly { id: string; nombre: string; fuente?: string | null; fedegolfClubId?: number | null; parTotal?: number | null }[],
  id: string,
): void {
  const ficha = catalogo.find(c => c.id === id)
  if (!ficha) return
  const { displayName, clubName } = cleanCourseName(ficha.nombre)
  const clubId = ficha.fedegolfClubId ?? null
  const hermanas = catalogo.filter(c => (c.fedegolfClubId ?? null) === clubId && cleanCourseName(c.nombre).displayName === displayName)
  const varones = hermanas.find(c => !isDamas(c.nombre)) ?? null
  const damas = hermanas.find(c => isDamas(c.nombre)) ?? null
  const entrada: CanchaGuardada = {
    displayName,
    clubName,
    clubId,
    varonesId: varones?.id ?? null,
    damasId: damas?.id ?? null,
    varonesParTotal: varones?.parTotal ?? null,
    damasParTotal: damas?.parTotal ?? null,
    fuente: ficha.fuente ?? null,
  }
  saveToStorage(RECENTS_KEY, conReciente(loadFromStorage<CanchaGuardada[]>(RECENTS_KEY, []), entrada))
}

const idsDe = (g: CanchaGuardada) => [g.varonesId, g.damasId].filter((id): id is string => !!id)

/** La entrada que arma el selector para la ficha vigente y su hermana de género (misma clave club + recorrido). */
function entradaVigente(r: CanchaCanonica): CanchaGuardada {
  const fichas: CanchaVigente[] = r.hermana ? [r.canonica, r.hermana] : [r.canonica]
  const damas = fichas.find(f => isDamas(f.nombre)) ?? null
  const varones = fichas.find(f => !isDamas(f.nombre)) ?? null
  const { displayName, clubName } = cleanCourseName((varones ?? r.canonica).nombre)
  return {
    displayName,
    clubName,
    clubId: r.canonica.fedegolf_club_id,
    varonesId: varones?.id ?? null,
    damasId: damas?.id ?? null,
    varonesParTotal: varones?.par_total ?? null,
    damasParTotal: damas?.par_total ?? null,
    fuente: r.canonica.fuente,
  }
}

/**
 * Lleva cada entrada a su ficha vigente. Una entrada cuyas fichas siguen vigentes queda igual; una redirigida se
 * reemplaza por la ficha canónica y su hermana de género (el selector elige la del género con su toggle); una sin
 * ninguna ficha vigente (archivada sin destino, borrada) sale; una cancha libre (sin ids) queda. Sin duplicados por
 * club + recorrido: gana la primera, que es la más reciente o la que el usuario puso antes.
 * `consultados`: los ids que se le pidieron a la base. Una entrada con algún id fuera de ese set (la agregó el usuario
 * mientras la consulta viajaba) queda intacta.
 *
 * Devuelve null si nada cambió (no hay que reescribir localStorage).
 */
export function revalidarCanchasGuardadas(
  lista: readonly CanchaGuardada[],
  vigentes: ReadonlyMap<string, CanchaCanonica>,
  consultados: ReadonlySet<string>,
): CanchaGuardada[] | null {
  let cambio = false
  const out: CanchaGuardada[] = []
  const vistas = new Set<string>()
  for (const g of lista) {
    const ids = idsDe(g)
    let entrada: CanchaGuardada | null = g
    if (ids.length > 0 && ids.every(id => consultados.has(id))) {
      const resueltas = ids.map(id => vigentes.get(id))
      const primera = resueltas.find((r): r is CanchaCanonica => !!r)
      if (!primera) entrada = null
      else if (resueltas.some(r => !r || r.redirigida)) entrada = entradaVigente(primera)
    }
    if (entrada !== g) cambio = true
    if (!entrada) continue
    const clave = `${entrada.clubId ?? 'null'}_${entrada.displayName}`
    if (vistas.has(clave)) { cambio = true; continue }
    vistas.add(clave)
    out.push(entrada)
  }
  return cambio ? out : null
}

/**
 * Estado de una lista guardada en localStorage (favoritos o recientes), revalidada una vez al montar. Se usa igual que
 * `useState`; quien la modifica sigue guardando con `saveToStorage`.
 */
export function useCanchasGuardadas(storageKey: string) {
  const estado = useState<CanchaGuardada[]>(() => loadFromStorage<CanchaGuardada[]>(storageKey, []))
  const setLista = estado[1]

  useEffect(() => {
    const ids = [...new Set(loadFromStorage<CanchaGuardada[]>(storageKey, []).flatMap(idsDe))]
    if (ids.length === 0) return
    let cancelado = false
    void canchaCanonica(createClient(), ids).then(vigentes => {
      // null = la base falló (ya reportado): la lista queda como estaba.
      if (cancelado || !vigentes) return
      setLista(prev => {
        const nueva = revalidarCanchasGuardadas(prev, vigentes, new Set(ids))
        if (!nueva) return prev
        saveToStorage(storageKey, nueva)
        return nueva
      })
    })
    return () => { cancelado = true }
  }, [storageKey, setLista])

  return estado
}
