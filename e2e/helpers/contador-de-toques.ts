import { expect, type Locator, type Page } from '@playwright/test'

/**
 * Cuenta los toques que le cuesta una tarea a un organizador con el teléfono en la mano. Único lugar donde se decide qué es
 * un toque (misión «crear torneo en el mínimo de toques», docs/superpowers/specs/2026-12-16-mision-crear-torneo.md):
 *
 * - `tocar`: un botón, un chip, un link, una fila = 1.
 * - `escribir`: enfocar el campo = 1; teclear o pegar no cuenta. Si el campo ya estaba enfocado al aparecer = 0.
 * - `elegir`: una lista nativa (<select>) = 2, abrirla y tocar la opción.
 * - `fecha`: el calendario nativo = 2, abrirlo y tocar el día.
 *
 * Lo que el spec hace para COMPROBAR (abrir una hoja y leerla) no pasa por acá y no cuenta.
 */
export class ContadorDeToques {
  readonly detalle: Array<{ que: string; n: number }> = []

  get n(): number {
    return this.detalle.reduce((suma, t) => suma + t.n, 0)
  }

  async tocar(control: Locator, que: string): Promise<void> {
    await control.click()
    this.detalle.push({ que, n: 1 })
  }

  async escribir(campo: Locator, texto: string, que: string): Promise<void> {
    await campo.waitFor({ state: 'visible' })
    const yaEnfocado = await campo.evaluate((el) => el === document.activeElement)
    if (!yaEnfocado) await campo.click()
    await campo.fill(texto)
    this.detalle.push({ que, n: yaEnfocado ? 0 : 1 })
  }

  async elegir(lista: Locator, opcion: { label: string } | { value: string }, que: string): Promise<void> {
    await lista.selectOption(opcion)
    this.detalle.push({ que, n: 2 })
  }

  async fecha(campo: Locator, iso: string, que: string): Promise<void> {
    await campo.fill(iso)
    this.detalle.push({ que, n: 2 })
  }

  /** Resumen por acción, con las repetidas juntas: «Agregar grupo ×6 (6)». */
  resumen(): string {
    const porAccion = new Map<string, { veces: number; n: number }>()
    for (const { que, n } of this.detalle) {
      const previo = porAccion.get(que) ?? { veces: 0, n: 0 }
      porAccion.set(que, { veces: previo.veces + 1, n: previo.n + n })
    }
    return [...porAccion].map(([que, { veces, n }]) => `  ${String(n).padStart(3)}  ${que}${veces > 1 ? ` ×${veces}` : ''}`).join('\n')
  }
}

/**
 * El torneo quedó listo para partir: la hoja «Revisar e iniciar» deja confirmar. Es comprobación, no cuenta toques, y
 * cierra la hoja sin iniciar. Devuelve los avisos que la hoja muestra sin bloquear (p. ej. jugadores sin tee).
 */
export async function esperarListoParaIniciar(page: Page): Promise<string[]> {
  await page.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const hoja = page.getByRole('dialog', { name: 'Revisar' })
  const confirmar = hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })
  await expect(confirmar, 'la hoja de revisión deja iniciar').toBeEnabled({ timeout: 20_000 })
  // «Por confirmar» (pantalla 9): lo que no impide iniciar.
  const avisos = await hoja.getByTestId('revisar-por-confirmar').locator('li').allInnerTexts()
  await hoja.getByRole('button', { name: 'Volver', exact: true }).click()
  await expect(hoja).toBeHidden()
  return avisos.map((a) => a.replace(/\s+/g, ' ').trim())
}
