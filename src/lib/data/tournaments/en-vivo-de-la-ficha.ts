// La copa en juego en la ficha del torneo (`/torneo/[slug]`): el mismo armado que la página del en vivo
// (`fetchTorneoEnVivoRow` + `armarTorneoEnVivo`, con la sesión de quien mira), para que la ficha arranque con el
// marcador al día y después se actualice por polling a `/live` (`useTorneoEnVivo`). Solo servidor.
import 'server-only'

import { captureError } from '@/lib/error-tracking'
import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import { nombresDePerfil } from '@/lib/data/nombres-de-perfil'
import { crucesDeLaLlaveDelTorneo } from '@/lib/data/tournaments/cruces-de-la-llave-servidor'
import { armarTorneoEnVivo, fetchTorneoEnVivoRow, type TorneoEnVivo } from './en-vivo'
import type { Client } from './leaderboard'

/** `null` = no se pudo armar (ya reportado): la ficha lo dice y ofrece recargar; nunca cae a una tabla individual. */
export async function torneoEnVivoDeLaFicha(supabase: Client, slug: string, visorConSesion: boolean): Promise<TorneoEnVivo | null> {
  try {
    const row = await fetchTorneoEnVivoRow(supabase, slug)
    if (!row) return null
    return await armarTorneoEnVivo(supabase, row, { visorConSesion, leerIndices: indicesDePerfil, leerNombres: nombresDePerfil, leerCruces: crucesDeLaLlaveDelTorneo })
  } catch (err) {
    void captureError(err, { context: 'torneo.ficha.copa-en-juego', meta: { slug } })
    return null
  }
}
