/**
 * La salida guardada en el teléfono (de la copa o de parejas, `TipoDeSalida`): qué tarjetas anota este teléfono en la
 * misma salida (dos matches, o dos parejas, en una pantalla). Sin señal tras una recarga, el anotador abre igual con las dos (cada una con su copia local del
 * scorer, `saveScorerGrupoSnapshot`). Se guarda bajo el código de CADA tarjeta: abrir el link del Match 4 sin señal
 * también abre la salida entera.
 */

import type { TipoDeSalida } from '@/lib/torneo/pantalla-de-la-salida'

// La clave no cambia aunque ahora guarde también salidas de parejas: una copia ya guardada sigue abriendo sin señal.
const PREFIJO = 'golfers-salida-copa:'
const VERSION = 1

export interface TarjetaDeLaSalidaLocal {
  codigo: string
  /** Nombre del grupo («Match 3»). */
  grupo: string | null
}

export interface SalidaDeCopaLocal {
  v: typeof VERSION
  /** Quien anota: la copia de otro usuario en el mismo teléfono no se usa. */
  userId: string
  /** Slug del torneo: la pestaña Leaderboard. */
  slug: string
  /** Qué pantalla de salida (`TipoDeSalida`). Una copia anterior a las parejas no lo trae: es de la copa. */
  tipo: TipoDeSalida
  /** En el orden de salida (`sort_order`). */
  tarjetas: TarjetaDeLaSalidaLocal[]
}

/**
 * Guarda la salida bajo el código de cada tarjeta. Las tarjetas que estaban en la copia anterior de ESTA salida y ya no
 * están (se la pasaron a otro teléfono, se borró) se borran: sin señal, su link no vuelve a abrir la salida vieja.
 */
export function guardarSalidaDeCopa(salida: Omit<SalidaDeCopaLocal, 'v'>): void {
  try {
    const nuevas = new Set(salida.tarjetas.map(t => t.codigo))
    for (const c of nuevas) {
      for (const vieja of leerCruda(c)?.tarjetas ?? []) {
        if (nuevas.has(vieja.codigo)) continue
        // Solo si esa clave guarda esta misma salida (no la de otra salida de este teléfono).
        if (leerCruda(vieja.codigo)?.tarjetas.some(t => nuevas.has(t.codigo))) localStorage.removeItem(PREFIJO + vieja.codigo)
      }
    }
    const valor = JSON.stringify({ ...salida, v: VERSION })
    for (const c of nuevas) localStorage.setItem(PREFIJO + c, valor)
  } catch { /* sin almacenamiento: con señal se resuelve igual */ }
}

/**
 * Ya no es una tarjeta de la salida (el servidor lo dijo): se borra, y las hermanas se reescriben sin ella para que sin
 * señal su link no la vuelva a abrir.
 */
export function olvidarSalidaDeCopa(codigo: string): void {
  try {
    const copia = leerCruda(codigo)
    localStorage.removeItem(PREFIJO + codigo)
    for (const t of copia?.tarjetas ?? []) {
      if (t.codigo === codigo) continue
      const hermana = leerCruda(t.codigo)
      if (!hermana?.tarjetas.some(h => h.codigo === codigo)) continue
      const resto = { ...hermana, tarjetas: hermana.tarjetas.filter(h => h.codigo !== codigo) }
      localStorage.setItem(PREFIJO + t.codigo, JSON.stringify(resto))
    }
  } catch { /* nada */ }
}

/** La copia guardada bajo `codigo` tal cual (validada), sin mirar usuario ni si contiene a `codigo`. */
function leerCruda(codigo: string): SalidaDeCopaLocal | null {
  try {
    const raw = localStorage.getItem(PREFIJO + codigo)
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<SalidaDeCopaLocal>
    if (s.v !== VERSION || typeof s.userId !== 'string' || typeof s.slug !== 'string' || !Array.isArray(s.tarjetas)) return null
    const tarjetas = s.tarjetas.filter((t): t is TarjetaDeLaSalidaLocal => typeof t?.codigo === 'string' && t.codigo !== '')
    return { v: VERSION, userId: s.userId, slug: s.slug, tipo: s.tipo === 'parejas' ? 'parejas' : 'copa', tarjetas }
  } catch {
    return null
  }
}

/**
 * La salida guardada de `codigo`, o null (no hay, corrupta, de otra versión, de otro usuario o sin esa tarjeta).
 * `userId` null: se acepta la copia sin mirar de quién es. Lo usa `useSalidaDelAnotador` para abrir AL TIRO (leer la sesión
 * puede tardar hasta 8 s sin señal) y después descarta la copia si la sesión es de otro usuario.
 */
export function leerSalidaDeCopa(codigo: string, userId: string | null): SalidaDeCopaLocal | null {
  const s = leerCruda(codigo)
  if (!s) return null
  if (userId && s.userId !== userId) return null
  return s.tarjetas.some(t => t.codigo === codigo) ? s : null
}
