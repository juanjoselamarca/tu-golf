// Manda el aviso push de un regalo a una persona. Sin --enviar solo muestra qué mandaría (prueba en seco).
// Uso: node --env-file=.env.local scripts/regalos/enviar.mjs <clave> --a <correo> [--enviar]
// Primero se prueba con la cuenta propia (--a tu correo) y, si se ve bien, se manda a la persona.
// Es un envío a mano y aprobado por Juanjo: no mira la preferencia «Novedades de Golfers+».
import { readFileSync } from 'node:fs'
import webpush from 'web-push'
import { createClient } from '@supabase/supabase-js'

const args = process.argv.slice(2)
const clave = args[0]
const correo = args[args.indexOf('--a') + 1]
const enviar = args.includes('--enviar')
const r = JSON.parse(readFileSync('src/lib/regalos.json', 'utf8'))[clave]
if (!r || args.indexOf('--a') < 0 || !correo) {
  console.error('Uso: node --env-file=.env.local scripts/regalos/enviar.mjs <clave> --a <correo> [--enviar]')
  process.exit(1)
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { data: perfil, error: e1 } = await sb.from('profiles').select('id').eq('email', correo.trim().toLowerCase()).maybeSingle()
if (e1) throw e1
if (!perfil) { console.error(`No hay cuenta con el correo ${correo}.`); process.exit(1) }
const { data: subs, error: e2 } = await sb.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id', perfil.id)
if (e2) throw e2

const url = `/regalo/${clave}`
const payload = JSON.stringify({
  title: r.aviso.titulo, body: r.aviso.texto, tag: `regalo-${clave}`,
  url, data: { url }, actions: [{ action: 'open', title: r.aviso.boton }],
})
console.log(`Para ${correo}: ${subs.length} dispositivo(s) con avisos.`)
console.log(`  ${r.aviso.titulo}\n  ${r.aviso.texto}\n  [${r.aviso.boton}] → ${url}`)
if (!subs.length) { console.log('No tiene avisos activados: no le llegaría nada.'); process.exit(1) }
if (!enviar) { console.log('\nPrueba en seco. Para mandarlo de verdad, agrega --enviar.'); process.exit(0) }

// Mismo contacto que src/lib/push/deliver.ts.
webpush.setVapidDetails(process.env.VAPID_CONTACT_EMAIL || 'mailto:juanjoselamarca@gmail.com',
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)
let ok = 0
for (const s of subs) {
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, timeout: 5000 })
    ok++
  } catch (e) {
    // 404/410: ese dispositivo ya no existe (app desinstalada o permiso revocado). No se borra acá: lo limpia el envío normal.
    console.log(`  un dispositivo no lo recibió (${e.statusCode ?? e.message})`)
  }
}
console.log(ok ? `Enviado a ${ok} de ${subs.length} dispositivo(s).` : 'No llegó a ningún dispositivo.')
process.exit(ok ? 0 : 1)
