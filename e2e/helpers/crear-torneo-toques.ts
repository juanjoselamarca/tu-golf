import type { SupabaseClient } from '@supabase/supabase-js'
import { getTestUserId } from './ronda-fixture'

/** Datos y limpieza del spec `crear-torneo-toques`. Todo lo que crea lleva este prefijo y es del usuario e2e. */
export const PREFIJO_TOQUES = 'E2E Toques'
export const EQUIPOS = ['Junior', 'Senior'] as const

const NOMBRES = ['Andrés', 'Benjamín', 'Carlos', 'Diego', 'Eduardo', 'Felipe', 'Gonzalo', 'Hernán']
const APELLIDOS = ['Prueba', 'Ensayo', 'Muestra', 'Ejemplo']

/** Como la manda el comité por WhatsApp: «Nombre Apellido, índice», una línea por jugador (hasta 32). */
export function listaParaPegar(desde: number, hasta: number): string {
  return Array.from({ length: hasta - desde }, (_, i) => {
    const k = desde + i
    return `${NOMBRES[k % NOMBRES.length]} ${APELLIDOS[Math.floor(k / NOMBRES.length)]}, ${(4 + k * 0.7).toFixed(1)}`
  }).join('\n')
}

/** YYYY-MM-DD de acá a `dias`. */
export function fechaEn(dias: number): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Borra los torneos, el evento y los borradores que dejó el spec. Solo del usuario e2e y solo con el prefijo. */
export async function borrarTorneosDePrueba(admin: SupabaseClient): Promise<void> {
  const userId = await getTestUserId()
  const { data: torneos, error } = await admin.from('tournaments').select('id').eq('organizer_id', userId).like('name', `${PREFIJO_TOQUES}%`)
  if (error) throw new Error(`[toques] leer torneos de prueba: ${error.message}`)
  for (const { id } of torneos ?? []) {
    await admin.from('torneos_dos_formatos').delete().or(`torneo_primero.eq.${id},torneo_segundo.eq.${id}`)
    const borrado = await admin.from('tournaments').delete().eq('id', id)
    if (borrado.error) throw new Error(`[toques] borrar torneo ${id}: ${borrado.error.message}`)
  }
  await admin.from('tournament_drafts').delete().eq('owner_id', userId).like('config->>name', `${PREFIJO_TOQUES}%`)
}
