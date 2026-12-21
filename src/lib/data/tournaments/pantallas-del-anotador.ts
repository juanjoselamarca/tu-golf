/**
 * src/lib/data/tournaments/pantallas-del-anotador.ts
 *
 * Las pantallas del scorer que `userId` tiene EN CURSO en los torneos de un evento: una por pantalla
 * (`pantallasDeLasTarjetas`: las tarjetas de una salida que se anotan juntas van en una, «Anotar Match 3 y 4»). Quién
 * anota lo decide la tarjeta (`fetchTarjetasQueAnoto`, la regla `anotaLaRonda`); acá nunca se vuelve a decidir.
 *
 * La usan la portada del evento (un botón por pantalla) y el en vivo de cada torneo (`siguientePasoDelAnotador`: sus
 * tarjetas de ese torneo, o la siguiente del evento si recién finalizó una ahí). Un error de la base se propaga: cada
 * quien decide cómo caer.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchTarjetasQueAnoto, rutaDeLaTarjeta } from './tarjetas-que-anoto'
import { pantallasDeLasTarjetas } from '@/lib/torneo/pantalla-de-la-salida'
import type { TarjetaQueAnotaEnElEvento } from '@/golf/torneo/entrada-del-evento'

export async function fetchPantallasQueAnotaEnElEvento(
  supabase: Pick<SupabaseClient, 'from'>,
  userId: string,
  torneos: ReadonlyArray<{ id: string; slug: string }>,
): Promise<TarjetaQueAnotaEnElEvento[]> {
  const slugs = torneos.map(t => t.slug)
  const leidas = await fetchTarjetasQueAnoto(supabase, userId, { torneoIds: torneos.map(t => t.id) })
  return pantallasDeLasTarjetas(leidas.filter(t => t.torneo && slugs.includes(t.torneo.slug)))
    .map(pantalla => ({
      torneoSlug: pantalla[0].torneo!.slug,
      grupos: pantalla.map(t => t.torneo!.grupo),
      href: rutaDeLaTarjeta(pantalla[0].codigo),
    }))
}
