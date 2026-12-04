/**
 * La salida de la copa guardada en el teléfono: qué tarjetas anota este teléfono en la misma salida (dos matches en
 * una pantalla). Sin señal tras una recarga, el anotador abre igual con las dos (cada una con su copia local del
 * scorer, `saveScorerGrupoSnapshot`). Se guarda bajo el código de CADA tarjeta: abrir el link del Match 4 sin señal
 * también abre la salida entera.
 */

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
  /** En el orden de salida (`sort_order`). */
  tarjetas: TarjetaDeLaSalidaLocal[]
}

export function guardarSalidaDeCopa(salida: Omit<SalidaDeCopaLocal, 'v'>): void {
  try {
    const valor = JSON.stringify({ ...salida, v: VERSION })
    for (const t of salida.tarjetas) localStorage.setItem(PREFIJO + t.codigo, valor)
  } catch { /* sin almacenamiento: con señal se resuelve igual */ }
}

/** Ya no es una salida de copa (el servidor lo dijo): se borra para que sin señal no abra lo que no es. */
export function olvidarSalidaDeCopa(codigo: string): void {
  try { localStorage.removeItem(PREFIJO + codigo) } catch { /* nada */ }
}

/**
 * La salida guardada de `codigo`, o null (no hay, corrupta, de otra versión, de otro usuario o sin esa tarjeta).
 * `userId` null (sin sesión legible, sin señal): se acepta la copia, como la del scorer.
 */
export function leerSalidaDeCopa(codigo: string, userId: string | null): SalidaDeCopaLocal | null {
  try {
    const raw = localStorage.getItem(PREFIJO + codigo)
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<SalidaDeCopaLocal>
    if (s.v !== VERSION || typeof s.userId !== 'string' || typeof s.slug !== 'string' || !Array.isArray(s.tarjetas)) return null
    if (userId && s.userId !== userId) return null
    const tarjetas = s.tarjetas.filter((t): t is TarjetaDeLaSalidaLocal => typeof t?.codigo === 'string' && t.codigo !== '')
    if (!tarjetas.some(t => t.codigo === codigo)) return null
    return { v: VERSION, userId: s.userId, slug: s.slug, tarjetas }
  } catch {
    return null
  }
}
