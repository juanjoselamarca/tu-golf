/**
 * src/lib/push/subscriptions.ts — acceso a `push_subscriptions` (service role).
 *
 * Toda escritura de suscripciones pasa por acá. Las políticas RLS no dan acceso
 * al rol anon y sólo lo propio al authenticated (migración 20260929): las filas
 * anónimas (user_id NULL) existen únicamente vía estas funciones, después de
 * que la API route validó el request.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { secretsMatch } from '@/lib/secrets'
import { esTablaAusente } from '@/lib/data/pg-errors'
import type { PushSubscriptionJson } from './schemas'

export { PushSubscriptionJsonSchema, type PushSubscriptionJson } from './schemas'
export { secretsMatch }

/** El endpoint ya está registrado con otro secreto `auth`: no es este dispositivo. */
export class SubscriptionOwnershipError extends Error {
  constructor() { super('La suscripción pertenece a otro dispositivo') }
}

export interface UpsertSubscriptionInput {
  subscription: PushSubscriptionJson
  /** Usuario dueño. Si viene undefined NO se toca el user_id existente (un
   *  request anónimo nunca "des-asigna" la suscripción de un usuario). */
  userId?: string
}

/**
 * Upsert por endpoint. Devuelve el id de la fila y si ya estaba: un endpoint que el
 * dispositivo usaba y el servidor ya no tiene se borró por muerto (410/404 al enviar).
 *
 * Prueba de posesión: si el endpoint ya existe, el `auth` enviado tiene que
 * coincidir con el guardado. Si no, se rechaza SIN escribir — de otro modo un
 * anónimo con el endpoint ajeno sobrescribiría sus claves (rompiendo la
 * entrega real y habilitando el DELETE), y con sesión se lo reasignaría.
 */
export async function upsertPushSubscription(
  admin: SupabaseClient,
  input: UpsertSubscriptionInput,
): Promise<{ id: string; existed: boolean }> {
  const { subscription, userId } = input

  const { data: existing } = await admin
    .from('push_subscriptions')
    .select('id, auth')
    .eq('endpoint', subscription.endpoint)
    .maybeSingle()
  if (existing && !secretsMatch(existing.auth as string, subscription.keys.auth)) {
    throw new SubscriptionOwnershipError()
  }

  const row: Record<string, unknown> = {
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    updated_at: new Date().toISOString(),
  }
  if (userId) row.user_id = userId

  const { data, error } = await admin
    .from('push_subscriptions')
    .upsert(row, { onConflict: 'endpoint' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`push_subscriptions upsert: ${error?.message ?? 'sin fila'}`)
  return { id: data.id as string, existed: Boolean(existing) }
}

/**
 * Busca la suscripción por endpoint y exige que el secreto `auth` coincida:
 * es la prueba de posesión del dispositivo para operaciones anónimas
 * (dejar de seguir). Un endpoint ajeno sin su `auth` no sirve.
 */
export async function findOwnedSubscription(
  admin: SupabaseClient,
  endpoint: string,
  authSecret: string,
): Promise<{ id: string; user_id: string | null } | null> {
  const { data } = await admin
    .from('push_subscriptions')
    .select('id, user_id, auth')
    .eq('endpoint', endpoint)
    .maybeSingle()
  if (!data || !secretsMatch(data.auth as string, authSecret)) return null
  return { id: data.id as string, user_id: (data.user_id as string | null) ?? null }
}

/**
 * El servicio de push rotó la suscripción del dispositivo (pushsubscriptionchange).
 * Con la prueba de posesión de la VIEJA (endpoint + auth) se actualiza la MISMA
 * fila con la nueva: el id no cambia, así los watchers (rondas seguidas, con o
 * sin cuenta) sobreviven a la rotación. Devuelve null si la vieja no es de
 * este dispositivo o no existe.
 *
 * Si el endpoint nuevo YA existe como otra fila:
 *  - con el mismo `auth` que manda el dispositivo, es el mismo dispositivo (se
 *    suscribió con el endpoint nuevo antes de que el SW avisara la rotación).
 *    Se fusionan: los watchers de la vieja pasan a la fila nueva y la vieja se
 *    borra. Un 409 acá dejaba huérfanas las rondas seguidas (review #449 M3).
 *  - con otro `auth`, es de otro dispositivo: conflicto (409), no se toca nada.
 */
export async function rotatePushSubscription(
  admin: SupabaseClient,
  old: { endpoint: string; auth: string },
  next: PushSubscriptionJson,
): Promise<{ id: string } | null> {
  const owned = await findOwnedSubscription(admin, old.endpoint, old.auth)
  if (!owned) return null
  if (next.endpoint !== old.endpoint) {
    const { data: clash } = await admin
      .from('push_subscriptions')
      .select('id, auth, user_id')
      .eq('endpoint', next.endpoint)
      .neq('id', owned.id)
      .maybeSingle()
    if (clash) {
      if (!secretsMatch(clash.auth as string, next.keys.auth)) throw new SubscriptionOwnershipError()
      return mergeSubscriptionRows(admin, owned, { id: clash.id as string, user_id: (clash.user_id as string | null) ?? null }, next)
    }
  }
  const { error } = await admin
    .from('push_subscriptions')
    .update({ endpoint: next.endpoint, p256dh: next.keys.p256dh, auth: next.keys.auth, updated_at: new Date().toISOString() })
    .eq('id', owned.id)
  if (error) throw new Error(`push_subscriptions rotate: ${error.message}`)
  return { id: owned.id }
}

/** Device-owned follows and the column that makes each one unique per device. */
const DEVICE_WATCHER_TABLES = [
  { table: 'round_watchers', key: 'ronda_codigo' },
  { table: 'tournament_watchers', key: 'target' },
] as const

/**
 * Moves the follows of device `fromId` to `intoId`, dropping first the ones `intoId` already has (unique per device and
 * key). Deleting `from` afterwards cascades: a follow left behind is a follow lost. A missing table (code deployed before
 * its migration) has nothing to move.
 */
async function moveDeviceWatchers(
  admin: SupabaseClient,
  { table, key }: (typeof DEVICE_WATCHER_TABLES)[number],
  fromId: string,
  intoId: string,
): Promise<void> {
  const { data: alreadyFollowed, error: readError } = await admin.from(table).select(key).eq('push_subscription_id', intoId)
  if (readError) {
    if (esTablaAusente(readError)) return
    throw new Error(`${table} merge (read): ${readError.message}`)
  }
  const duplicates = ((alreadyFollowed ?? []) as Array<Record<string, string>>).map(w => w[key])
  if (duplicates.length > 0) {
    const { error } = await admin.from(table).delete().eq('push_subscription_id', fromId).in(key, duplicates)
    if (error) throw new Error(`${table} merge (dedupe): ${error.message}`)
  }
  const { error: moveError } = await admin.from(table).update({ push_subscription_id: intoId }).eq('push_subscription_id', fromId)
  if (moveError) throw new Error(`${table} merge (move): ${moveError.message}`)
}

/**
 * Fusiona la fila vieja del dispositivo en la que ya tiene el endpoint nuevo:
 * sobrevive `into` (su endpoint es el vigente). Los watchers de `from` (rondas y
 * torneos) pasan a `into`; los que `into` ya tiene se descartan. Si `from` tenía
 * usuario e `into` no, lo hereda.
 */
async function mergeSubscriptionRows(
  admin: SupabaseClient,
  from: { id: string; user_id: string | null },
  into: { id: string; user_id: string | null },
  next: PushSubscriptionJson,
): Promise<{ id: string }> {
  for (const watcherTable of DEVICE_WATCHER_TABLES) await moveDeviceWatchers(admin, watcherTable, from.id, into.id)

  const patch: Record<string, unknown> = { p256dh: next.keys.p256dh, auth: next.keys.auth, updated_at: new Date().toISOString() }
  if (from.user_id && !into.user_id) patch.user_id = from.user_id
  const { error: keysError } = await admin.from('push_subscriptions').update(patch).eq('id', into.id)
  if (keysError) throw new Error(`push_subscriptions merge (keys): ${keysError.message}`)

  const { error: dropError } = await admin.from('push_subscriptions').delete().eq('id', from.id)
  if (dropError) throw new Error(`push_subscriptions merge (drop): ${dropError.message}`)
  return { id: into.id }
}

/** Borra suscripciones que el proveedor declaró muertas (410/404). Cascada → round_watchers y tournament_watchers. */
export async function deleteStaleSubscriptions(admin: SupabaseClient, endpoints: string[]): Promise<void> {
  if (endpoints.length === 0) return
  await admin.from('push_subscriptions').delete().in('endpoint', endpoints)
}

/** Borra la suscripción de un usuario autenticado (logout / desactivar). */
export async function deleteUserSubscription(admin: SupabaseClient, userId: string, endpoint: string): Promise<void> {
  await admin.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', userId)
}
