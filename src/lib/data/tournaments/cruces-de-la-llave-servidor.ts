// src/lib/data/tournaments/cruces-de-la-llave-servidor.ts
//
// Los cruces de la llave para pantallas PÚBLICAS (solo servidor). `tournament_bracket_matches` solo la lee
// `authenticated` (migración 20261222120000): con el cliente anónimo del en vivo público la llave no llegaría. Va con
// el cliente de servicio, acotado a UN torneo que el visor ya pudo leer con su propio cliente (la fila del torneo pasa
// por RLS antes): la llave de un torneo público es pública por diseño, como sus grupos. Mismo patrón que
// `nombresDePerfil` e `indicesDePerfil`: las capas de datos que viajan al navegador lo reciben inyectado.
import 'server-only'

import { createAdminClient } from '@/lib/supabaseAdmin'
import { leerCrucesDeLaLlave } from './llave'
import type { LeerCrucesDeLaLlave } from './llave-en-vivo'

export const crucesDeLaLlaveDelTorneo: LeerCrucesDeLaLlave = (torneoId) => leerCrucesDeLaLlave(createAdminClient(), torneoId)
