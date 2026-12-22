// #777 — el índice que se escribe al crear la cuenta llega a profiles.indice.
//
// register/page.tsx manda el índice en user_metadata.indice (los plus en negativo: "+2" → -2) y el trigger
// handle_new_user lo copia con public.indice_de_metadata. Un valor inválido (texto, fuera de rango) no puede
// tumbar el alta: la cuenta se crea igual, con el índice vacío.
//
// La base de pruebas copia el esquema de PROD cada noche (test-db-sync.yml): hasta que la migración
// 20261222150000_indice_del_registro se aplica en prod, la función no existe ahí y los casos se saltan con
// aviso. Desde que existe, corren siempre, y desde VENCE_EL_SALTO la ausencia es un error: una migración que
// nunca se aprobó, o una función renombrada, no puede dejar estos casos saltados para siempre. La señal es que PostgREST no encuentre la función (PGRST202); el
// service role la puede ejecutar, y además se comprueba que la función misma lea bien un plus.
//
// Crea usuarios efímeros en la base de pruebas y los borra al final.
// Skipea sin credenciales, así el `vitest run` de pre-push lo saltea limpio.
// Correr: npm run test:integration

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const hasCreds = Boolean(supabaseUrl && serviceKey)

/** Pasada esta fecha, que la función no exista en la base de pruebas es un error (no un salto). */
const VENCE_EL_SALTO = new Date('2027-01-05T00:00:00Z')
/** El seed nocturno aborta si encuentra cuentas fuera de este dominio (scripts/test-db/seed.mjs). */
const DOMINIO_PRUEBAS = '@golfersplus-test.local'

const creados: string[] = []
let migracionAplicada = false

describe.skipIf(!hasCreds)('registro: handle_new_user copia el índice', () => {
  const admin = () => createClient(supabaseUrl as string, serviceKey as string, { auth: { persistSession: false } })

  async function altaConIndice(indice: unknown): Promise<number | null> {
    const sb = admin()
    const marker = randomUUID().slice(0, 8)
    const { data, error } = await sb.auth.admin.createUser({
      email: `registro-indice-${marker}${DOMINIO_PRUEBAS}`,
      password: `Pw-${randomUUID()}`,
      email_confirm: true,
      user_metadata: { name: 'Prueba Índice', indice },
    })
    if (error) throw new Error(`createUser: ${error.message}`)
    creados.push(data.user.id)
    const { data: perfil, error: pErr } = await sb.from('profiles').select('indice').eq('id', data.user.id).single()
    if (pErr) throw new Error(`profiles: ${pErr.message}`)
    return perfil.indice == null ? null : Number(perfil.indice)
  }

  beforeAll(async () => {
    const { error } = await admin().rpc('indice_de_metadata', { meta: {} })
    migracionAplicada = error?.code !== 'PGRST202'
    if (!migracionAplicada && new Date() >= VENCE_EL_SALTO) {
      throw new Error('public.indice_de_metadata no existe en la base de pruebas: ¿se aprobó 20261222150000_indice_del_registro en prod?')
    }
    if (!migracionAplicada) console.warn('[registro-indice] la base de pruebas aún no tiene 20261222150000: casos saltados')
  })

  afterAll(async () => {
    const sb = admin()
    const fallidos: string[] = []
    for (const id of creados) {
      const { error } = await sb.auth.admin.deleteUser(id)
      if (error) fallidos.push(`${id}: ${error.message}`)
    }
    if (fallidos.length) throw new Error(`no se borraron cuentas de prueba: ${fallidos.join('; ')}`)
  }, 60_000)

  it('indice_de_metadata lee un plus y descarta basura', async ctx => {
    if (!migracionAplicada) ctx.skip()
    const sb = admin()
    expect(Number((await sb.rpc('indice_de_metadata', { meta: { indice: -2 } })).data)).toBe(-2)
    expect((await sb.rpc('indice_de_metadata', { meta: { indice: 'abc' } })).data).toBeNull()
  })

  it('un plus (-2) queda como -2', async ctx => {
    if (!migracionAplicada) ctx.skip()
    expect(await altaConIndice(-2)).toBe(-2)
  })

  it('un índice con decimal queda con un decimal', async ctx => {
    if (!migracionAplicada) ctx.skip()
    expect(await altaConIndice(18.5)).toBe(18.5)
  })

  it('los bordes del rango WHS (-10 y 54) se guardan', async ctx => {
    if (!migracionAplicada) ctx.skip()
    expect(await altaConIndice(-10)).toBe(-10)
    expect(await altaConIndice(54)).toBe(54)
  })

  it('sin índice, el alta queda con el índice vacío', async ctx => {
    if (!migracionAplicada) ctx.skip()
    expect(await altaConIndice(null)).toBeNull()
  })

  it('basura o fuera de rango no tumba el alta: índice vacío', async ctx => {
    if (!migracionAplicada) ctx.skip()
    expect(await altaConIndice('abc')).toBeNull()
    expect(await altaConIndice(185)).toBeNull()
    expect(await altaConIndice(-11)).toBeNull()
    expect(await altaConIndice('1e2')).toBeNull()
    expect(await altaConIndice({ x: 1 })).toBeNull()
  })
}, 60_000)
