// Lectura de `profiles.genero` de los usuarios pedidos, con el cliente que se le pase (sesión o servicio). Gemela de
// `nombres-de-perfil-lectura.ts`: la comparten `perfiles-existentes.ts` (server-only) y el asistente de «Nueva ronda».

import type { SupabaseClient } from '@supabase/supabase-js'

/** El género (`profiles.genero`, tal cual) de cada id que es un perfil. Lanza si la base no responde. */
export async function leerGenerosDePerfilesCon(
  cliente: Pick<SupabaseClient, 'from'>,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return new Map()
  const { data, error } = await cliente.from('profiles').select('id, genero').in('id', unicos)
  if (error) throw error
  return new Map((data ?? []).map(p => [p.id as string, (p.genero as string | null) ?? null]))
}
