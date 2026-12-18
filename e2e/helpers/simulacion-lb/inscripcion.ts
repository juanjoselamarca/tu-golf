import type { Page } from '@playwright/test'
import { foto, type Bitacora } from './base'
import type { Jugador } from './datos'

/**
 * Inscripción del LB Open con el modelo decidido el 4-dic: el COMITÉ inscribe a cada jugador desde el panel
 * («Agregar jugador»), con su tee y su lado. El jugador ya no se inscribe solo: /torneo/<slug>/unirse dice «Te inscribe
 * el comité». Lo usan la simulación completa, la de inscripción y la de perfiles.
 */

export type Medida = { torneo: string; clave: string; modo: string; toques: number; ms: number; ok: boolean; nota?: string }

export async function irAInscritos(p: Page, url: string) {
  // Sin `?paso=`, antes de iniciar se abre el panel v4: los inscritos tienen su pestaña.
  const conPaso = new URL(url, 'http://x'); conPaso.searchParams.set('paso', 'inscritos')
  await p.goto(/^https?:/.test(url) ? conPaso.toString() : conPaso.pathname + conPaso.search)
  await p.getByRole('button', { name: 'Agregar jugador' }).waitFor({ timeout: 20_000 }).catch(async () => {
    await p.getByRole('tab', { name: /Inscritos/ }).click().catch(() => {})
  })
}

/** Un alta desde la hoja «Agregar jugador». Cuenta toques (clics y campos) y el tiempo de punta a punta.
 *  `conCuenta`: «Buscar» su perfil (si tiene cuenta); si no, «A mano» con su índice (22 si no tiene). */
export async function alta(p: Page, b: Bitacora, torneo: string, j: Jugador, lado: string | null, conFoto: boolean, conCuenta: boolean): Promise<Medida> {
  const t0 = Date.now()
  let toques = 0
  conCuenta = conCuenta && j.cuenta
  const modo = conCuenta ? 'con-cuenta' : 'sin-cuenta'
  const toca = async (f: () => Promise<unknown>) => { await f(); toques++ }
  try {
    await toca(() => p.getByRole('button', { name: 'Agregar jugador' }).click())
    const hoja = p.getByRole('dialog').last()
    if (conCuenta) {
      await toca(() => hoja.getByRole('button', { name: 'Buscar' }).click())
      await toca(() => hoja.locator('#alta-perfil').fill(j.nombre.split(' ')[0] + ' Sim'))
      const op = hoja.getByRole('button', { name: new RegExp(j.nombre) }).first()
      await op.waitFor({ timeout: 10_000 })
      await toca(() => op.click())
    } else {
      await toca(() => hoja.getByRole('button', { name: 'A mano' }).click())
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
