// Manda el aviso push de un regalo a una persona. Sin --enviar solo muestra qué mandaría (prueba en seco).
// Uso: node_modules/.bin/tsx --env-file=.env.local scripts/regalos/enviar.mjs <clave> --a <correo> [--enviar]
// Primero se prueba con la cuenta propia (--a tu correo) y, si se ve bien, se manda a la persona.
// Es un envío a mano y aprobado por Juanjo: no mira la preferencia «Novedades de Golfers+».
// Corre con tsx para usar la entrega canónica de src/lib/push/deliver.ts (VAPID, TTL, timeout, muertas).
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import deliver from '../../src/lib/push/deliver.ts'
import subscriptions from '../../src/lib/push/subscriptions.ts'

const { deliverToSubscriptions, sendWebPush, ensureVapidInitialized, TTL_ROUND_FINISHED_SECONDS } = deliver
const { deleteStaleSubscriptions } = subscriptions
const PROD = 'https://golfersplus.vercel.app'

const args = process.argv.slice(2)
const clave = args[0]
const iA = args.indexOf('--a')
const correo = iA >= 0 ? args[iA + 1] : undefined
const enviar = args.includes('--enviar')
const regalos = JSON.parse(readFileSync('src/lib/regalos.json', 'utf8'))
const r = Object.prototype.hasOwnProperty.call(regalos, clave) ? regalos[clave] : null
if (!r || !correo || correo.startsWith('--')) {
  console.error('Uso: node_modules/.bin/tsx --env-file=.env.local scripts/regalos/enviar.mjs <clave> --a <correo> [--enviar]')
  process.exit(1)
}

// Un push no se puede retirar: antes de mandarlo, la página con el pase y el botón tienen que estar en producción.
async function enProduccion() {
  const ok = async (ruta, contiene) => {
    try {
      const res = await fetch(PROD + ruta, { redirect: 'follow' })
      if (!res.ok) return `${ruta} responde ${res.status}`
      if (contiene && !(await res.text()).includes(contiene)) return `${ruta} todavía no trae la versión nueva`
      return null
    } catch (e) { return `${ruta} no responde (${e.message})` }
  }
  return (await Promise.all([ok(`/regalo/${clave}`, 'data-regalo="pase"'), ok('/sw.js', 'openActionsOf')])).filter(Boolean)
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { data: perfil, error: e1 } = await sb.from('profiles').select('id').eq('email', correo.trim().toLowerCase()).maybeSingle()
if (e1) throw e1
if (!perfil) { console.error(`No hay cuenta con el correo ${correo}.`); process.exit(1) }
const { data: subs, error: e2 } = await sb.from('push_subscriptions').select('endpoint,p256dh,auth').eq('user_id', perfil.id)
if (e2) throw e2

const url = `/regalo/${clave}`
const payload = JSON.stringify({
  title: r.aviso.titulo, body: r.aviso.texto, tag: `regalo-${clave}`,
  url, data: { url }, actions: [{ action: 'open', title: r.aviso.boton }],
})
console.log(`Para ${correo}: ${subs.length} registro(s) de avisos.`)
console.log(`  ${r.aviso.titulo}\n  ${r.aviso.texto}\n  [${r.aviso.boton}] → ${url}`)
const faltan = await enProduccion()
for (const f of faltan) console.log(`  ⚠ ${f}`)
if (!subs.length) { console.log('No tiene avisos activados: no le llegaría nada.'); process.exit(1) }
// Sin las claves de avisos, cada envío fallaría y parecería una falla pasajera: se detecta antes, también en seco.
try { ensureVapidInitialized() } catch (e) { console.error(`Faltan o están mal las claves VAPID en .env.local (${e.message}).`); process.exit(1) }
if (!enviar) { console.log('\nPrueba en seco. Para mandarlo de verdad, agrega --enviar.'); process.exit(0) }
if (faltan.length) { console.error('\nNo se mandó: primero hay que promover a producción.'); process.exit(1) }

const res = await deliverToSubscriptions(subs, payload, sendWebPush, { ttlSeconds: TTL_ROUND_FINISHED_SECONDS })
// «Aceptado» es que Google lo recibió, no que el teléfono lo mostró. Los muertos se borran como en la app
// (/api/push/send): ese dispositivo pide uno nuevo la próxima vez que abra Golfers+ (syncPushOnOpen).
await deleteStaleSubscriptions(sb, res.staleEndpoints)
console.log(`Google lo aceptó para ${res.sent} de ${subs.length} registro(s).`)
if (res.staleEndpoints.length) console.log(`  ${res.staleEndpoints.length} registro(s) muerto(s), borrado(s): se renuevan al abrir la app.`)
if (res.transientFailed) console.log(`  ${res.transientFailed} con falla pasajera.`)
if (res.staleEndpoints.length) console.log(`${res.staleEndpoints.length} registro(s) ya no existen (aparato o navegador que no se usa).`)
if (res.transientFailed) console.log(`${res.transientFailed} falló por algo pasajero: se puede reintentar.`)
process.exit(res.sent ? 0 : 1)
