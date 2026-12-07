import { expect, test, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminDePruebas, simulacionHabilitada, Bitacora, foto, login, nuevoContexto, CLAVE } from './helpers/simulacion-lb/base'
import { email, jugador, limpiar, ORGANIZADOR, PAREJAS, JUNIORS, SENIORS, TODOS, LEONES_DAMAS, type Jugador } from './helpers/simulacion-lb/datos'

/**
 * Simulación SOLO de la inscripción del LB Open con el modelo decidido el 4-dic: el COMITÉ inscribe a todos desde el
 * panel (índice, tee, lado); los anotadores con su cuenta («Con cuenta»), el resto sin cuenta. Mide toques y tiempo por
 * alta y revisa en la base lo que quedó (tee, lado, HCP, cuenta ligada). Base de PRUEBAS, nunca prod.
 * Correr: node --env-file=.env.local scripts/test-db/e2e-local.mjs -- simulacion-lb-inscripcion.spec.ts --project=simulacion-lb
 */

/** Los anotadores de la prueba en la mesa: van con su cuenta. El resto, sin cuenta. */
const CON_CUENTA = new Set(['j1', 's2', 'j3', 'j5', 's6', 's1', 'j7'])

type Medida = { torneo: string; clave: string; modo: string; toques: number; ms: number; ok: boolean; nota?: string }

test('LB Open: inscripción por el comité', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo local contra la base de pruebas')
  test.setTimeout(40 * 60_000)
  const admin = adminDePruebas()
  const b = new Bitacora()
  b.log(`=== inscripción comité ${new Date().toISOString()}`)
  await limpiar(admin, (s) => b.log(s))
  await asegurarCuentas(admin, b)
  // El junior sin índice de la simulación grande: acá el comité le pone 22 (como en la prueba en la mesa).
  const medidas: Medida[] = []

  const ctx = await nuevoContexto(browser, b, 'comite')
  const p = await ctx.newPage()
  await login(p, ORGANIZADOR.email)
  const ryder = await crearTorneo(p, b, 'SIM LB Ryder Junior vs Senior', 'Match Play', 'Hoyos 1-9', ['Junior', 'Senior'])
  const ph = await crearTorneo(p, b, 'SIM LB Padre-Hijo', 'Scramble', 'Hoyos 10-18', ['General'])
  // Vincular (dos formatos) desde el PH, como la simulación grande.
  await p.goto(ph)
  await p.getByRole('combobox', { name: 'Se juega junto a' }).selectOption({ index: 1 })
  await p.getByRole('textbox', { name: 'Nombre del evento' }).fill('SIM LB Open 2026')
  await p.getByRole('radio', { name: 'SIM LB Ryder Junior vs Senior' }).check()
  await p.getByRole('button', { name: 'Vincular torneos' }).click()
  await p.waitForTimeout(2500)

  // ── Ryder: 12 jugadores con lado ──
  const ryderJug = [...JUNIORS, ...SENIORS].map((j) => ({ j, lado: j.clave.startsWith('j') ? 'Junior' : 'Senior' }))
  await irAInscritos(p, ryder)
  await foto(p, 'i01-ryder-inscritos-vacio')
  for (const [k, { j, lado }] of ryderJug.entries()) medidas.push(await alta(p, b, 'ryder', j, lado, k === 0 || k === 2))
  await foto(p, 'i02-ryder-inscritos-lleno')

  // ── Padre-Hijo: 16 jugadores (los 12 del Ryder otra vez + 4 solo PH) ──
  const phJug = PAREJAS.flatMap((pa) => [pa.hijo, pa.padre]).map((c) => jugador(c))
  await irAInscritos(p, ph)
  await foto(p, 'i03-ph-inscritos-vacio')
  for (const [k, j] of phJug.entries()) medidas.push(await alta(p, b, 'ph', j, null, k === 0))
  await foto(p, 'i04-ph-inscritos-lleno')

  // ── Modo «Varios» (lista pegada): ¿sirve para el LB? Solo se mira, no se usa. ──
  await p.getByRole('button', { name: 'Agregar jugador' }).click()
  await p.getByRole('button', { name: 'Varios' }).click()
  await p.locator('textarea').fill('Prueba Uno, 12,0\nPrueba Dos, 3.4')
  await foto(p, 'i05-varios-preview')
  const pideTeeVarios = await p.getByRole('radiogroup', { name: 'Tee de salida' }).count()
  b.log(`Varios pide tee: ${pideTeeVarios > 0}`)
  await p.keyboard.press('Escape').catch(() => {})

  // ── Lo que quedó en la base ──
  const slugs = [ryder, ph].map((u) => u.split('/organizador/')[1].split('/')[0])
  const { data: ts } = await admin.from('tournaments').select('id, slug, name, hcp_calc_mode, course_id').in('slug', slugs)
  const filas: string[] = []
  const malTee: string[] = []
  for (const t of ts ?? []) {
    const { data: cats } = await admin.from('categories').select('id, name').eq('tournament_id', t.id)
    const { data: pls, error: errPls } = await admin.from('players').select('*, profiles:user_id(name)').eq('tournament_id', t.id)
    if (errPls) throw new Error(`no se pudieron leer los inscritos de ${t.name}: ${errPls.message}`)
    const { data: tees } = await admin.from('course_tees').select('id, nombre, course_id, rating, slope')
      .in('id', (pls ?? []).map((x) => x.tee_id).filter(Boolean))
    b.log(`[${t.name}] hcp_calc_mode=${t.hcp_calc_mode} course=${t.course_id} jugadores=${pls?.length}`)
    for (const x of pls ?? []) {
      const tee = tees?.find((y) => y.id === x.tee_id)
      const nombre = x.player_name ?? x.profiles?.name ?? '?'
      const fila = `${t.name.includes('Ryder') ? 'RY' : 'PH'} | ${nombre} | user=${x.user_id ? 'sí' : 'no'} | lado=${cats?.find((c) => c.id === x.category_id)?.name ?? '-'} | idx=${x.handicap_at_registration ?? '-'} | tee=${tee ? `${tee.nombre}${tee.course_id === LEONES_DAMAS ? ' (DAMAS)' : ''} ${tee.rating}/${tee.slope}` : 'SIN TEE'}`
      filas.push(fila)
      // Nadie sin tee y cada dama en la carta de DAMAS (el bug del 6-dic: los con cuenta quedaban «Elegir tee»).
      const delGuion = TODOS.find((j) => j.nombre === nombre)
      if (!delGuion || !tee || (delGuion.genero === 'F' && tee.course_id !== LEONES_DAMAS)) malTee.push(`${t.name}: ${nombre}`)
    }
    if (pls?.[0]) b.log(`columnas players: ${Object.keys(pls[0]).join(',')}`)
  }
  b.log('--- base ---\n' + filas.join('\n'))
  b.log('--- medidas ---\n' + medidas.map((m) => `${m.torneo} ${m.clave} ${m.modo} toques=${m.toques} ${(m.ms / 1000).toFixed(1)}s ${m.ok ? 'OK' : 'FALLÓ'} ${m.nota ?? ''}`).join('\n'))
  b.volcar()
  await ctx.close()
  // Sin esto el expect de abajo pasaría en vacío si la lectura falla: 12 del Ryder + 16 del Padre-Hijo.
  expect(filas, 'filas leídas de la base').toHaveLength(28)
  expect(malTee, 'inscritos sin tee, fuera del guion o dama fuera de la carta de damas').toEqual([])
  expect(medidas.filter((m) => !m.ok).map((m) => `${m.torneo}:${m.clave}`)).toEqual([])
})

/** Como `crearCuentas`, pero reutiliza las cuentas que `limpiar` no pudo borrar (corridas anteriores). */
async function asegurarCuentas(admin: SupabaseClient, b: Bitacora) {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const existentes = new Map((data?.users ?? []).map((u) => [u.email, u.id]))
  const cuentas = [
    { clave: 'org', nombre: ORGANIZADOR.nombre, indice: 12.0 as number | null, genero: 'M', pro: true },
    ...TODOS.filter((x) => x.cuenta).map((x) => ({ clave: x.clave, nombre: x.nombre, indice: x.indice, genero: x.genero, pro: false })),
  ]
  for (const c of cuentas) {
    let id = existentes.get(email(c.clave))
    if (id) {
      await admin.auth.admin.updateUserById(id, { password: CLAVE, user_metadata: { name: c.nombre } })
      b.log(`reutilizo ${email(c.clave)}`)
    } else {
      const { data: d, error } = await admin.auth.admin.createUser({ email: email(c.clave), password: CLAVE, email_confirm: true, user_metadata: { name: c.nombre } })
      if (error) throw new Error(`createUser ${c.clave}: ${error.message}`)
      id = d.user.id
    }
    const { error: e2 } = await admin.from('profiles').upsert({
      id, email: email(c.clave), name: c.nombre, role: 'player', indice: c.indice, genero: c.genero,
      subscription_tier: c.pro ? 'pro' : 'free',
    }, { onConflict: 'id' })
    if (e2) throw new Error(`profile ${c.clave}: ${e2.message}`)
  }
}

async function crearTorneo(p: Page, b: Bitacora, nombre: string, formato: 'Match Play' | 'Scramble', hoyos: string, cats: string[]): Promise<string> {
  await p.goto('/organizador/nuevo')
  await p.getByRole('button', { name: /Empezar desde cero/i }).click()
  await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 20_000 })
  const main = p.getByRole('main')
  await main.getByRole('textbox', { name: 'Nombre' }).first().fill(nombre)
  await main.getByRole('textbox', { name: 'Fecha de inicio' }).fill('2026-12-10')
  await main.getByRole('button', { name: formato, exact: true }).click()
  await main.getByRole('button', { name: 'Neto', exact: true }).click()
  if (cats.length === 2) {
    await main.getByRole('combobox', { name: '¿Cómo se juega?' }).selectOption({ label: 'Por equipos (copa)' })
    for (const [k, n] of cats.entries()) await main.getByRole('textbox', { name: `Equipo ${k + 1}`, exact: true }).fill(n)
  } else {
    await main.getByRole('textbox', { name: 'Nombre', exact: true }).nth(1).fill(cats[0])
  }
  await main.getByRole('textbox', { name: 'Fecha', exact: true }).fill('2026-12-10')
  await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  await main.getByText(/Los Leones/).first().waitFor({ timeout: 10_000 })
  await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption({ label: hoyos })
  await p.waitForTimeout(1500)
  if (await main.locator('input[name="tee-mode"][value="manual"]').count()) await main.getByText('El admin asigna jugador por jugador').click()
  await p.getByRole('button', { name: /Crear torneo/i }).click()
  const tCrear = Date.now()
  await p.waitForURL((u) => /\/organizador\/[^/]+/.test(u.pathname) && !u.pathname.startsWith('/organizador/nuevo'), { timeout: 45_000 })
    .catch(async (e) => { await foto(p, `i00-no-creo-${formato}`); throw e })
  b.log(`crear ${nombre}: ${((Date.now() - tCrear) / 1000).toFixed(1)} s hasta el panel`)
  await p.waitForTimeout(2500)
  b.log(`creado ${nombre} → ${p.url()}`)
  return p.url().split('?')[0]
}

async function irAInscritos(p: Page, url: string) {
  await p.goto(url)
  await p.getByRole('button', { name: 'Agregar jugador' }).waitFor({ timeout: 20_000 }).catch(async () => {
    await p.getByRole('tab', { name: /Inscritos/ }).click().catch(() => {})
  })
}

/** Un alta desde la hoja «Agregar jugador». Cuenta toques (clics y campos) y el tiempo de punta a punta. */
async function alta(p: Page, b: Bitacora, torneo: string, j: Jugador, lado: string | null, conFoto: boolean): Promise<Medida> {
  const t0 = Date.now()
  let toques = 0
  const conCuenta = CON_CUENTA.has(j.clave) && j.cuenta
  const modo = conCuenta ? 'con-cuenta' : 'sin-cuenta'
  const toca = async (f: () => Promise<unknown>) => { await f(); toques++ }
  try {
    await toca(() => p.getByRole('button', { name: 'Agregar jugador' }).click())
    const hoja = p.getByRole('dialog').last()
    if (conCuenta) {
      await toca(() => hoja.getByRole('button', { name: 'Con cuenta' }).click())
      await toca(() => hoja.locator('#alta-perfil').fill(j.nombre.split(' ')[0] + ' Sim'))
      const op = hoja.getByRole('button', { name: new RegExp(j.nombre) }).first()
      await op.waitFor({ timeout: 10_000 })
      await toca(() => op.click())
    } else {
      await toca(() => hoja.getByRole('button', { name: 'Sin cuenta' }).click())
      await toca(() => hoja.locator('#guest-name').fill(j.nombre))
      const idx = j.indice ?? 22
      await toca(() => hoja.locator('#guest-hcp').fill(String(idx).replace('.', ',')))
    }
    {
      // Con o sin cuenta, el comité elige el tee en la misma hoja.
      const teeRe = new RegExp(`^${j.tee === 'negras' ? 'negr' : j.tee}${j.genero === 'F' ? '.*damas' : '(?!.*damas)'}`, 'i')
      const tee = hoja.getByRole('radio', { name: teeRe }).first()
      if (await tee.count()) await toca(() => tee.click())
      else b.hallazgo({ sev: 'P1', rol: 'comité', que: `${torneo}: no aparece el tee «${j.tee}${j.genero === 'F' ? ' damas' : ''}» para ${j.nombre}` })
    }
    if (lado) {
      const r = hoja.getByRole('radio', { name: lado, exact: true })
      if (await r.count()) { if ((await r.getAttribute('aria-checked')) !== 'true') await toca(() => r.click()) }
      else b.hallazgo({ sev: 'P1', rol: 'comité', que: `${torneo}: la hoja no ofrece el lado ${lado}` })
    }
    if (conFoto) await foto(p, `i10-${torneo}-alta-${j.clave}-${modo}`)
    await toca(() => hoja.getByRole('button', { name: 'Agregar', exact: true }).click())
    await p.waitForTimeout(1500)
    const aviso = await hoja.locator('[role="alert"], [role="note"]').allInnerTexts().catch(() => [])
    // La hoja ¿se cierra sola tras agregar? (si queda abierta, el siguiente alta ahorra un toque)
    const sigueAbierta = await hoja.isVisible().catch(() => false)
    if (sigueAbierta) await p.getByRole('button', { name: 'Cerrar' }).last().click().catch(() => {})
    await p.getByText(j.nombre).first().waitFor({ timeout: 10_000 })
    return { torneo, clave: j.clave, modo, toques, ms: Date.now() - t0, ok: true, nota: `${sigueAbierta ? 'hoja-abierta' : 'hoja-cerrada'} ${aviso.join(' | ').slice(0, 120)}` }
  } catch (e) {
    await foto(p, `i99-error-${torneo}-${j.clave}`)
    b.hallazgo({ sev: 'P1', rol: 'comité', que: `${torneo}: no se pudo agregar a ${j.nombre} (${modo}): ${String(e).slice(0, 200)}` })
    await p.keyboard.press('Escape').catch(() => {})
    return { torneo, clave: j.clave, modo, toques, ms: Date.now() - t0, ok: false }
  }
}
