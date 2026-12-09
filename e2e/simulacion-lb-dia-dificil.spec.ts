import { expect, test, type Browser, type Page } from '@playwright/test'
import { join } from 'node:path'
import { adminDePruebas, simulacionHabilitada, Bitacora, EVIDENCIA, foto, login, nuevoContexto, type Evento } from './helpers/simulacion-lb/base'
import { abrirFila, crearGrupos, iniciar, irAPaso, slugDe } from './helpers/simulacion-lb/comun'
import { crearCuentasDD, emailDD, jugadorDD, limpiarDD, MATCHES_DD, ORGANIZADOR_DD, PREFIJO_DD } from './helpers/simulacion-lb/dia-dificil/datos-dd'
import { jugarSalida1, jugarSalida2, type ResultadoSalida1 } from './helpers/simulacion-lb/dia-dificil/salidas-dd'
import { cerrarTorneo, compararDD, copaEmpatada, corregirTrasFinalizar, leerCopa, matchFinalizadoEnJuego, reabrirUnMatchEnJuego } from './helpers/simulacion-lb/dia-dificil/comite-dd'

/**
 * Segunda simulación del LB Open: «día difícil» del Ryder (4 matches en 2 salidas, hoyos 1-9, Los Leones) contra la
 * BASE DE PRUEBAS. Casos: copa empatada (y tras cerrar), retiro a mitad de match, corregir un hoyo tras finalizar,
 * cerrar y volver (página y contexto), match mixto con 6 golpes (SI del que recibe), doble toque y carrera del traspaso.
 *
 * Correr:  node --env-file=.env.local scripts/test-db/e2e-local.mjs -- simulacion-lb-dia-dificil.spec.ts --project=simulacion-lb
 * Evidencia: <repo>/.claude/evidencia/simulacion-lb-dia-dificil/ (bitacora.log/json, fotos, api-*.json, caso5-*.txt).
 */
// Se juega HOY (no el 10-dic): con fecha futura la ficha pública dice «Por jugar» aunque haya golpes (P2 ya reportado
// por la simulación principal, tournament-status.ts:69) y taparía el caso 1.
const HOY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
process.env.SIM_LB_EVIDENCIA ||= join(EVIDENCIA, '..', 'simulacion-lb-dia-dificil')

test('LB Open: día difícil del Ryder', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo corre local contra la base de pruebas (e2e-local.mjs)')
  const admin = adminDePruebas()
  const b = new Bitacora()
  const t0 = Date.now()
  b.log(`=== día difícil ${new Date().toISOString()}`)
  await limpiarDD(admin, (s) => b.log(s))
  const ids = await crearCuentasDD(admin)
  const orgCtx = await nuevoContexto(browser, b, 'organizador')
  const org = await orgCtx.newPage()
  try {
    await login(org, ORGANIZADOR_DD.email)
    const ev = await prepararEvento(org, b)
    await inscribir(browser, b, ev, admin, ids)
    await armar(org, b, ev).catch(async (e) => { await foto(org, 'dd-29-error-armado'); throw e })
    // LB-29: con el Ryder iniciado y el Padre-Hijo sin iniciar, un jugador que no anota toca «¿Anotas? Ingresa».
    await soyAnotadorSinTarjeta(browser, b, ev).catch((e) => b.hallazgo({ sev: 'P1', rol: 'jugador (Soy anotador)', que: `LB-29 no terminó: ${String(e).slice(0, 200)}` }))

    // Salida 1: mixto + retiro + doble «Siguiente».
    const s1: ResultadoSalida1 = await jugarSalida1(browser, b, ev)
    // Caso 3a: con la salida 2 sin jugar (torneo en juego), ¿se puede corregir un match ya finalizado?
    await matchFinalizadoEnJuego(org, b, ev, MATCHES_DD[1].grupo).catch((e) => b.hallazgo({ sev: 'P2', rol: 'simulación', que: `caso 3a no terminó: ${String(e).slice(0, 200)}` }))
    // Caso 3c: el comité reabre SOLO M1 (torneo en juego), corrige el hoyo 9 y lo re-finaliza; M2-M4 no cambian.
    await reabrirUnMatchEnJuego(org, b, ev, admin, ids, 'M1').catch(async (e) => { await foto(org, 'dd-39-error-reabrir-m1'); b.hallazgo({ sev: 'P1', rol: 'organizador (reabrir un match)', que: `caso 3c no terminó: ${String(e).slice(0, 220)}`, evidencia: 'dd-39-error-reabrir-m1.png' }) })
    // Salida 2: cerrar y volver, carrera del traspaso, doble «Finalizar».
    await jugarSalida2(browser, b, ev, admin, ids)

    // Oráculo con todo finalizado (caso 5 incluido) y caso 1: copa empatada, antes y después de cerrar.
    compararDD(b, await leerCopa(org, ev.slugRyder, 'final-inicial'), false, s1)
    await copaEmpatada(browser, b, ev, 'todo-finalizado', 'empate')
    if (await cerrarTorneo(org, b, ev, 'primer-cierre')) {
      await copaEmpatada(browser, b, ev, 'tras-cerrar', 'empate')
      // Caso 3b: reabrir y corregir M3 (hoyo 9: 6 → 5): M3 queda AS y la copa pasa a Junior 2,5 – 1,5.
      const corregido = await corregirTrasFinalizar(org, b, ev, admin, ids).catch(async (e) => {
        await foto(org, 'dd-69-error-correccion')
        b.hallazgo({ sev: 'P1', rol: 'organizador (corrección)', que: `No se pudo corregir el match finalizado por Reabrir → Tomar la tarjeta: ${String(e).slice(0, 220)}`, evidencia: 'dd-69-error-correccion.png' })
        return false
      })
      if (corregido) {
        const copaReabierta = await leerCopa(org, ev.slugRyder, 'tras-corregir-reabierto')
        const m3 = copaReabierta?.matches.find((m) => m.grupo === 'Match 3')
        b.log(`tras corregir (torneo reabierto): M3 ${m3?.marcador} ${m3?.estado}; copa decidida=${copaReabierta?.marcador.decidida} virtual=${copaReabierta?.marcador.virtual}`)
        await cerrarTorneo(org, b, ev, 'tras-corregir')
        compararDD(b, await leerCopa(org, ev.slugRyder, 'final-corregido'), true, null)
        await copaEmpatada(browser, b, ev, 'corregido-y-cerrado', 'Junior')
      }
    }
  } finally {
    b.log(`duración: ${Math.round((Date.now() - t0) / 1000)} s`)
    b.volcar()
    await orgCtx.close()
    if (process.env.SIM_LB_LIMPIAR_AL_FINAL === '1') await limpiarDD(admin, (s) => b.log(s))
  }
})

/** Crea el Ryder (copa Junior/Senior) y un Padre-Hijo vacío para tener la portada del evento, como el jueves. */
async function prepararEvento(p: Page, b: Bitacora): Promise<Evento> {
  const ryder = await crearTorneo(p, b, `${PREFIJO_DD} Ryder`, 'Match Play', 'Hoyos 1-9')
  const ph = await crearTorneo(p, b, `${PREFIJO_DD} Padre-Hijo`, 'Scramble', 'Hoyos 10-18')
  await p.getByRole('combobox', { name: 'Se juega junto a' }).selectOption({ index: 1 })
  await p.getByRole('textbox', { name: 'Nombre del evento' }).fill(`${PREFIJO_DD} Open`)
  await p.getByRole('radio', { name: `${PREFIJO_DD} Ryder` }).check()
  await p.getByRole('button', { name: 'Vincular torneos' }).click()
  await p.getByRole('button', { name: 'Vincular torneos' }).waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
  for (const url of [ph, ryder]) {
    await p.goto(url)
    await p.getByRole('button', { name: 'Abrir inscripciones' }).click()
    await p.getByRole('button', { name: 'Abrir inscripciones' }).waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
  }
  await p.goto(`${ryder}?paso=preparar`)
  await p.getByText('Orden, nombre y portada del evento', { exact: true }).click()
  const portada = await p.getByRole('link', { name: 'Ver portada' }).getAttribute('href')
  await foto(p, 'dd-10-evento-listo')
  const ev = { ryder, ph, portada: portada!.split('?')[0], slugRyder: slugDe(ryder), slugPh: slugDe(ph) }
  b.log(`evento: ${JSON.stringify(ev)}`)
  return ev
}

async function crearTorneo(p: Page, b: Bitacora, nombre: string, formato: 'Match Play' | 'Scramble', hoyos: string): Promise<string> {
  await p.goto('/organizador/nuevo')
  await p.getByRole('button', { name: /Empezar desde cero/i }).click()
  await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 20_000 })
  const main = p.getByRole('main')
  await main.getByRole('textbox', { name: 'Nombre' }).first().fill(nombre)
  await main.getByRole('textbox', { name: 'Fecha de inicio' }).fill(HOY)
  await main.getByRole('button', { name: formato, exact: true }).click()
  await main.getByRole('button', { name: 'Neto', exact: true }).click()
  if (formato === 'Match Play') {
    await main.getByRole('combobox', { name: '¿Cómo se juega?' }).selectOption({ label: 'Por equipos (copa)' })
    for (const [k, eq] of ['Junior', 'Senior'].entries()) await main.getByRole('textbox', { name: `Equipo ${k + 1}`, exact: true }).fill(eq)
  } else {
    await main.getByRole('textbox', { name: 'Nombre', exact: true }).nth(1).fill('General')
  }
  await main.getByRole('textbox', { name: 'Fecha', exact: true }).fill(HOY)
  await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  await main.getByText(/Los Leones/).first().waitFor({ timeout: 10_000 })
  await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption({ label: hoyos })
  const manual = main.locator('input[name="tee-mode"][value="manual"]')
  await manual.waitFor({ state: 'attached', timeout: 15_000 })
  // Tras elegir los hoyos el editor se repinta y puede soltar el radio: se insiste hasta que quede marcado.
  await expect(async () => {
    await main.getByText('Tú eliges, jugador por jugador').click()
    expect(await manual.isChecked()).toBe(true)
  }).toPass({ timeout: 20_000 })
  await p.getByRole('button', { name: /Crear torneo/i }).click()
  await p.waitForURL(/\/organizador\/[^/]+\/jugadores/, { timeout: 45_000 })
  b.log(`creado ${nombre} → ${p.url()}`)
  return p.url().split('?')[0]
}

/** Cada jugador entra con su cuenta y se inscribe en el Ryder. */
async function inscribir(browser: Browser, b: Bitacora, ev: Evento, admin: ReturnType<typeof adminDePruebas>, ids: Record<string, string>) {
  const { data: t } = await admin.from('tournaments').select('id').eq('slug', ev.slugRyder).single()
  for (const m of MATCHES_DD) {
    for (const clave of [m.junior, m.senior]) {
      const ctx = await nuevoContexto(browser, b, `inscripcion-${clave}`)
      const p = await ctx.newPage()
      try {
        await login(p, emailDD(clave))
        await p.goto(`/torneo/${ev.slugRyder}/unirse`)
        await p.getByRole('button', { name: 'Inscribirme' }).click()
        await p.getByRole('button', { name: 'Inscribirme' }).waitFor({ state: 'hidden', timeout: 20_000 })
        // El botón se esconde antes de que la inscripción quede en la base: se espera la fila antes de cerrar el contexto.
        const t0 = Date.now()
        let n = 0
        do { ({ count: n } = await admin.from('players').select('id', { count: 'exact', head: true }).eq('tournament_id', t!.id).eq('user_id', ids[clave]) as { count: number }); if (n) break; await p.waitForTimeout(500) } while (Date.now() - t0 < 20_000)
        if (!n) { await foto(p, `dd-20-sin-fila-${clave}`); b.hallazgo({ sev: 'P1', rol: `jugador ${clave}`, que: `tras «Inscribirme» no quedó inscrito en la base a los 20 s`, evidencia: `dd-20-sin-fila-${clave}.png` }) }
      } catch (e) {
        await foto(p, `dd-20-error-inscripcion-${clave}`)
        b.hallazgo({ sev: 'P1', rol: `jugador ${clave}`, que: `no pudo inscribirse: ${String(e).slice(0, 200)}` })
      } finally {
        await ctx.close()
      }
    }
  }
}

/** Matches con hora (dos por salida), lado, grupo y tee de cada uno, anotador elegido antes de iniciar, e iniciar. */
async function armar(p: Page, b: Bitacora, ev: Evento) {
  await p.goto(ev.ryder)
  await irAPaso(p, 'Grupos')
  await crearGrupos(p, b, MATCHES_DD.map((m) => m.grupo), MATCHES_DD.map((m) => m.hora))
  await irAPaso(p, 'Inscritos')
  for (const m of MATCHES_DD) {
    for (const [clave, lado] of [[m.junior, 'Junior'], [m.senior, 'Senior']] as const) {
      const jj = jugadorDD(clave)
      await abrirFila(p, jj.nombre)
      await p.getByRole('combobox', { name: new RegExp(`^(Categoría|Equipo) de ${jj.nombre}$`) }).selectOption({ label: lado })
      await p.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
      await abrirFila(p, jj.nombre)
      await p.getByRole('combobox', { name: `Grupo de ${jj.nombre}`, exact: true }).selectOption({ label: m.grupo })
      await p.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
      const sel = p.getByRole('combobox', { name: `Tee de ${jj.nombre}` })
      const opciones = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? '').trim().toLowerCase() })))
      const delTee = opciones.filter((o) => o.v && o.t.startsWith(jj.tee))
      const op = (jj.genero === 'F' ? delTee.find((o) => o.t.includes('damas')) : delTee.find((o) => !o.t.includes('damas'))) ?? delTee[0]
      b.log(`tee de ${jj.nombre}: ${op?.t ?? '(ninguno)'} de ${JSON.stringify(opciones.map((o) => o.t))}`)
      if (jj.genero === 'F' && !op?.t.includes('damas')) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No hay tee «${jj.tee} damas» para ${jj.nombre}: el caso mixto no puede probar la carta DAMAS`, evidencia: 'dd-21-inscritos-armados.png' })
      if (op) { await sel.selectOption(op.v); await p.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {}) }
    }
  }
  await foto(p, 'dd-21-inscritos-armados')
  await irAPaso(p, 'Grupos')
  for (const m of MATCHES_DD) {
    const nombre = `Quién anota ${m.grupo}`
    const sel = p.getByRole('combobox', { name: nombre, exact: true })
    if (!(await sel.count())) continue // uno por salida: lo elige el primer match de su salida
    const valor = await sel.locator('option', { hasText: jugadorDD(m.anotador).nombre }).first().getAttribute('value')
    if ((await sel.inputValue()) === valor) continue
    await sel.selectOption(valor!)
    await p.waitForFunction(([a, v]) => { const e = document.querySelector(`select[aria-label="${a}"]`) as HTMLSelectElement | null; return !!e && !e.disabled && e.value === v }, [nombre, valor!] as const, { timeout: 15_000 })
  }
  await foto(p, 'dd-22-anotadores')
  const motivo = await iniciar(p, b, 'ryder dd')
  if (motivo) throw new Error(`no se pudo iniciar: ${motivo}`)
  await foto(p, 'dd-23-iniciado')
}

/** LB-29: «¿Anotas? Ingresa» sin tarjeta, a 390 px en claro y en oscuro (evidencia del aviso «Todavía…» + «pídele al organizador»). */
async function soyAnotadorSinTarjeta(browser: Browser, b: Bitacora, ev: Evento) {
  for (const oscuro of [false, true]) {
    const ctx = await nuevoContexto(browser, b, `soy-anotador-${oscuro ? 'oscuro' : 'claro'}`, { oscuro })
    try {
      const p = await ctx.newPage()
      await login(p, emailDD('ds1'))
      await p.goto(`${ev.portada}?anotar=1`, { waitUntil: 'domcontentloaded' })
      const aviso = p.getByTestId('portada-todavia-no-anotas')
      await expect(aviso).toBeVisible({ timeout: 20_000 })
      await expect(aviso).toContainText('pídele al organizador que te deje de anotador de tu grupo.')
      await expect(aviso).toContainText('tu tarjeta aparece cuando el organizador lo inicie.')
      await foto(p, `dd-30-soy-anotador-sin-tarjeta-${oscuro ? 'oscuro' : 'claro'}`)
      b.log(`LB-29 (${oscuro ? 'oscuro' : 'claro'}): ${(await aviso.innerText()).replace(/\s+/g, ' ')}`)
    } finally {
      await ctx.close()
    }
  }
}
