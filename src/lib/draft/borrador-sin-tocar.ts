// ¿El borrador sigue tal como nació? «Crear torneo» abre el editor al tiro y eso crea un borrador: si el organizador sale
// sin escribir nada, ese borrador en blanco se vuelve a usar la próxima vez y no se lista. Sin esto, cada vez que
// alguien se asoma a la pantalla quedaría un «Borrador sin nombre».

import { conModoElegido } from '@/golf/tournament-modo'
import { createInitialConfig } from './initial-config'
import type { TournamentConfig } from './types'

/**
 * Texto estable: no depende del orden de las llaves (Postgres reordena el JSONB), de los ids de categoría, de la versión
 * del schema ni de la marca «modo sin elegir» (los borradores en blanco de antes no la traen).
 */
function huella(config: unknown): string {
  const c = { ...(conModoElegido(config as TournamentConfig) as { categories?: unknown }), schema_version: 0 }
  const sinIds = Array.isArray(c.categories)
    ? { ...c, categories: c.categories.map((cat) => ({ ...(cat as object), id: '' })) }
    : c
  return JSON.stringify(sinIds, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  )
}

/** El nombre vive en la config: la columna `tournament_drafts.name` no la escribe nadie y salía siempre «sin nombre». */
export function nombreDelBorrador(config: unknown): string {
  const name = (config as { name?: unknown } | null)?.name
  return typeof name === 'string' ? name.trim() : ''
}

export function borradorSinTocar(config: unknown): boolean {
  if (!config || typeof config !== 'object') return false
  return huella(config) === huella(createInitialConfig())
}
