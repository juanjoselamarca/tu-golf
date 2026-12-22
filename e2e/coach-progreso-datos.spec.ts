import { test, expect, type Page, type Route } from '@playwright/test'

/**
 * E2E — /coach/progreso muestra los NÚMEROS correctos, no solo "carga".
 *
 * coach-deep y coach-taiger ya cubren que la página abre (regex con OR sobre todo el body). Aquí se afirma el
 * contrato entre `/api/coach/progress` y lo que el jugador lee:
 *
 *   1. Datos reales de la base de pruebas: el índice de "Hoy"/"Hándicap actual" es el de la API formateado como
 *      índice (un plus es "+1.0"), y el foco o el fallback coincide con `focus.kind`.
 *      Ojo: ese GET real autopuebla `round_metrics` del usuario e2e (`backfillRoundMetrics`, upsert idempotente con
 *      ignoreDuplicates, igual que coach-deep). Corre contra la app local + base de pruebas (e2e-local.mjs), nunca prod.
 *   2. Casos borde con la respuesta fijada (page.route: estos no tocan ninguna base):
 *      - distancia a la meta con los decimales que se muestran (12.34 → 12.3; meta 9.0 → "3.3 puntos");
 *      - hándicap plus: "+1.0" → meta "+2.0" = "1.0 puntos" (no 3.0 ni −1.0 por el signo);
 *      - 8.96 contra meta 9.0 se muestra "9.0" y dice "Estás en tu meta." (no "0.0 puntos para tu objetivo");
 *      - sin meta: "Hándicap actual" + link a fijarla en /coach;
 *      - sin hándicap: "—" y sin distancia inventada;
 *      - gráfico: < 2 rondas → mensaje de vacío; con rondas, "dif" de la última = delta + hándicap actual,
 *        "↓ mejorando" / "→ estable" según las últimas 5 de 18h contra las 5 previas, marca de 9 hoyos;
 *      - foco: frase humana desde la evidencia (spiral_rate 0.42 → "42% de tus bogeys…") y "Esta semana";
 *        fallback cold_start;
 *      - error de la API → "No pude cargar tu progreso" + "Reintentar" que vuelve a pedir y muestra los datos.
 *   3. Claro y oscuro: el título, el número y los rótulos de 12 px («Hoy», «Meta») y la distancia cumplen
 *      contraste WCAG AA (≥ 4.5) sobre su fondo.
 */

const PATH = '/coach/progreso'
const API = '**/api/coach/progress'

/** Mismo formato que `formatearIndice` de src/golf/handicap-index-range.ts (un plus que redondea a 0 es "0.0"). */
function indice(v: number): string {
  const d = Math.abs(v).toFixed(1)
  return v < 0 && d !== '0.0' ? `+${d}` : d
}

interface Punto {
  played_at: string | null
  delta_vs_handicap_expected: number
  holes_played: number
}

function payload(over: {
  currentHandicap?: number | null
  targetHandicap?: number | null
  targetDeadline?: string | null
  serie?: Punto[]
  focus?: Record<string, unknown>
}) {
  return {
    focus: over.focus ?? { kind: 'fallback', reason: 'cold_start' },
    target: {
      currentHandicap: over.currentHandicap === undefined ? 12.4 : over.currentHandicap,
      targetHandicap: over.targetHandicap === undefined ? 9 : over.targetHandicap,
      targetDeadline: over.targetDeadline === undefined ? null : over.targetDeadline,
    },
    serie: over.serie ?? [],
    activePlan: null,
    outcomes: [],
  }
}

/** Serie de n rondas de 18h, una por semana desde ene-2026, con los deltas dados. */
function serie18(deltas: number[]): Punto[] {
  return deltas.map((d, i) => ({
    played_at: new Date(Date.UTC(2026, 0, 4 + i * 7)).toISOString().slice(0, 10),
    delta_vs_handicap_expected: d,
    holes_played: 18,
  }))
}

async function abrirConRespuesta(page: Page, body: unknown) {
  await page.route(API, (route: Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }),
  )
  await page.goto(PATH, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'La bajada hacia tu meta' })).toBeVisible({ timeout: 20_000 })
}

/**
 * La tarjeta de meta (MetaResumen): el primer bloque de la columna que sigue al header del h1.
 * Por estructura y no por texto: "Hoy" está dentro de varios div anidados y un filtro por texto agarra el más interno.
 */
function tarjetaMeta(page: Page) {
  return page.locator('header:has(h1) + div > div').first()
}

test.describe('Coach progreso — datos reales de la base de pruebas', () => {
  test.beforeEach(async () => {
    test.skip(!process.env.E2E_TEST_USER_EMAIL, 'E2E_TEST_USER_EMAIL no configurado')
  })

  test('el índice y el foco que se leen son los de /api/coach/progress', async ({ page }) => {
    const serverErrors: string[] = []
    page.on('response', (r) => {
      if (r.status() >= 500) serverErrors.push(`${r.status()} ${r.url()}`)
    })
    const respuesta = page.waitForResponse((r) => r.url().includes('/api/coach/progress'), { timeout: 30_000 })
    await page.goto(PATH, { waitUntil: 'domcontentloaded' })
    const res = await respuesta
    // El usuario e2e tiene la beta del coach (setup-e2e-user.mjs): el gate no puede cerrarle la API.
    expect(res.status(), 'GET /api/coach/progress').toBe(200)
    const data = await res.json()

    await expect(page.getByRole('heading', { name: 'La bajada hacia tu meta' })).toBeVisible({ timeout: 20_000 })
    const actual: number | null = data.target.currentHandicap
    const meta: number | null = data.target.targetHandicap
    // Contrato de tipos: un numeric de Postgres como string haría que la app concatene "delta + hcp".
    for (const v of [actual, meta]) expect(v === null || typeof v === 'number', `hándicap numérico: ${v}`).toBe(true)
    const indiceTexto = actual == null ? '—' : indice(actual)

    // Cada número se lee junto a su rótulo (el div que le sigue), no contando coincidencias: la distancia
    // ("9.0 puntos…") puede escribirse igual que la meta.
    const tarjeta = tarjetaMeta(page)
    const rotuloActual = tarjeta.getByText(meta == null ? 'Hándicap actual' : 'Hoy', { exact: true })
    await expect(rotuloActual).toBeVisible()
    await expect(rotuloActual.locator('xpath=following-sibling::div[1]')).toHaveText(indiceTexto)
    if (meta != null) {
      await expect(tarjeta.getByText('Meta', { exact: true }).locator('xpath=following-sibling::div[1]')).toHaveText(
        indice(meta),
      )
    }

    if (data.focus.kind === 'fallback') {
      await expect(page.getByText('Todavía no tengo un foco claro para darte.')).toBeVisible()
    } else {
      await expect(page.getByText('Tu foco ahora')).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: String(data.focus.label) })).toBeVisible()
    }

    // Gráfico: con < 2 rondas (o sin hándicap) se dice que falta; si se dibuja, "dif" de la última = delta + hcp.
    const serie: Punto[] = data.serie
    if (serie.length < 2 || actual == null) {
      await expect(page.getByText(/Necesito al menos 2 rondas con diferencial/)).toBeVisible()
    } else {
      const ultima = serie[serie.length - 1]
      const dif = ultima.delta_vs_handicap_expected + actual
      // Un dif bajo cero hoy se muestra "-1.4" (bug abierto, ver test.fixme del gráfico): solo se afirma el caso ≥ 0.
      if (dif >= 0) await expect(page.getByText(`dif ${dif.toFixed(1)}`, { exact: true })).toBeVisible()
    }

    await expect(page.getByRole('link', { name: /Trabajar esto con el coach/ })).toHaveAttribute('href', '/coach')
    expect(serverErrors).toEqual([])
  })
})

test.describe('Coach progreso — meta y distancia (respuesta fijada)', () => {
  test('12.34 → meta 9.0: muestra 12.3 y "3.3 puntos para tu objetivo" con la fecha límite', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: 12.34, targetHandicap: 9, targetDeadline: '2027-03-31' }))
    const tarjeta = tarjetaMeta(page)
    await expect(tarjeta.getByText('Hoy', { exact: true })).toBeVisible()
    await expect(tarjeta.getByText('12.3', { exact: true })).toBeVisible()
    await expect(tarjeta.getByText('9.0', { exact: true })).toBeVisible()
    await expect(tarjeta).toContainText('3.3 puntos para tu objetivo')
    const fecha = await page.evaluate(() =>
      new Date('2027-03-31T00:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }),
    )
    await expect(tarjeta).toContainText(`antes de ${fecha}`)
    expect(fecha).toMatch(/31/)
    expect(fecha).toMatch(/2027/)
  })

  test('hándicap plus: +1.0 hacia +2.0 son 1.0 puntos (el signo no se invierte)', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: -1.04, targetHandicap: -2 }))
    const tarjeta = tarjetaMeta(page)
    await expect(tarjeta.getByText('+1.0', { exact: true })).toBeVisible()
    await expect(tarjeta.getByText('+2.0', { exact: true })).toBeVisible()
    await expect(tarjeta).toContainText('1.0 puntos para tu objetivo')
    await expect(tarjeta).not.toContainText('3.0 puntos')
    await expect(tarjeta).not.toContainText('Estás en tu meta')
  })

  test('8.96 contra meta 9.0 se lee "9.0" y "Estás en tu meta." (no "0.0 puntos")', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: 8.96, targetHandicap: 9 }))
    const tarjeta = tarjetaMeta(page)
    await expect(tarjeta.getByText('9.0', { exact: true })).toHaveCount(2)
    await expect(tarjeta.getByText('Estás en tu meta.')).toBeVisible()
    await expect(tarjeta).not.toContainText('puntos para tu objetivo')
  })

  test('bajo la meta (7.5 → 9.0) también dice "Estás en tu meta."', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: 7.5, targetHandicap: 9 }))
    await expect(tarjetaMeta(page).getByText('Estás en tu meta.')).toBeVisible()
  })

  test('sin meta: "Hándicap actual" y link para fijarla en /coach', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: 14.2, targetHandicap: null }))
    const tarjeta = tarjetaMeta(page)
    await expect(tarjeta.getByText('Hándicap actual', { exact: true })).toBeVisible()
    await expect(tarjeta.getByText('14.2', { exact: true })).toBeVisible()
    await expect(tarjeta.getByText('Meta', { exact: true })).toHaveCount(0)
    const link = page.getByRole('link', { name: /Fija tu meta con el coach/ })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', '/coach')
  })

  test('sin hándicap actual: "—" y ninguna distancia inventada', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: null, targetHandicap: 9, serie: serie18([1, 2, 3]) }))
    const tarjeta = tarjetaMeta(page)
    await expect(tarjeta.getByText('—', { exact: true })).toBeVisible()
    await expect(tarjeta).not.toContainText('puntos para tu objetivo')
    await expect(tarjeta).not.toContainText('Estás en tu meta')
    // Sin hándicap no hay diferencial que dibujar.
    await expect(page.getByText(/Necesito al menos 2 rondas con diferencial/)).toBeVisible()
  })
})

test.describe('Coach progreso — gráfico de avance (respuesta fijada)', () => {
  test('con 1 sola ronda pide al menos 2 y no dibuja el gráfico', async ({ page }) => {
    await abrirConRespuesta(page, payload({ serie: serie18([2.1]) }))
    await expect(page.getByText(/Necesito al menos 2 rondas con diferencial/)).toBeVisible()
    await expect(page.getByRole('img', { name: 'Diferenciales por ronda hacia la meta' })).toHaveCount(0)
  })

  test('10 rondas bajando: "↓ mejorando", dif de la última = delta + hcp y etiquetas hcp/meta', async ({ page }) => {
    // Previas 5: deltas +4…+3,2 (dif ≈ 16); últimas 5: −1…−2 (dif ≈ 10,9). Bajan bastante más que 0,3.
    const deltas = [4, 3.8, 3.6, 3.4, 3.2, -1, -1.2, -1.5, -1.8, -2]
    await abrirConRespuesta(page, payload({ currentHandicap: 12.4, targetHandicap: 9, serie: serie18(deltas) }))
    await expect(page.getByRole('img', { name: 'Diferenciales por ronda hacia la meta' })).toBeVisible()
    await expect(page.getByText('↓ mejorando')).toBeVisible()
    await expect(page.getByText('dif 10.4', { exact: true })).toBeVisible() // −2 + 12,4
    await expect(page.getByText('hcp 12.4', { exact: true })).toBeVisible()
    await expect(page.getByText('meta 9.0', { exact: true })).toBeVisible()
    await expect(page.getByText('Última ronda', { exact: true })).toBeVisible()
    // Solo 18h: no aparece la leyenda de 9 hoyos.
    await expect(page.getByText(/9 hoyos \(equiv\. 18h/)).toHaveCount(0)
  })

  test('10 rondas planas: "→ estable" (no se anuncia una mejora que no hay)', async ({ page }) => {
    await abrirConRespuesta(page, payload({ serie: serie18([1, 1.1, 0.9, 1, 1, 1, 0.9, 1.1, 1, 1]) }))
    await expect(page.getByText('→ estable')).toBeVisible()
    await expect(page.getByText('↓ mejorando')).toHaveCount(0)
  })

  test('última ronda de 9 hoyos: se rotula y aparece la leyenda 18h/9h', async ({ page }) => {
    const s = serie18([2, 1.5, 1])
    s.push({ played_at: '2026-02-01', delta_vs_handicap_expected: 0.5, holes_played: 9 })
    await abrirConRespuesta(page, payload({ currentHandicap: 10, targetHandicap: 8, serie: s }))
    await expect(page.getByText('Última ronda · 9 hoyos')).toBeVisible()
    await expect(page.getByText('dif 10.5', { exact: true })).toBeVisible()
    await expect(page.getByText('18 hoyos (tendencia)')).toBeVisible()
    await expect(page.getByText(/9 hoyos \(equiv\. 18h, más volátil\)/)).toBeVisible()
  })

  test('hándicap plus en el gráfico: etiquetas "hcp +1.0" y "meta +2.0"', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: -1, targetHandicap: -2, serie: serie18([0.5, 0.2, -0.4]) }))
    await expect(page.getByText('hcp +1.0', { exact: true })).toBeVisible()
    await expect(page.getByText('meta +2.0', { exact: true })).toBeVisible()
  })

  // BUG #920 (29-nov, revisión del spec): AvanceChart.tsx muestra el diferencial con toFixed(1) ("dif -1.4") al lado de
  // "hcp +1.0" (formatearIndice). En WHS un diferencial bajo cero se escribe plus, como el índice: el jugador lee que
  // jugó peor cuando jugó 0.4 mejor que su índice. Arreglo (fuera de e2e/): `dif ${formatearIndice(last.dif)}`.
  test.fixme('diferencial plus se escribe "+1.4", igual que el índice (no "-1.4")', async ({ page }) => {
    await abrirConRespuesta(page, payload({ currentHandicap: -1, targetHandicap: -2, serie: serie18([0.5, 0.2, -0.4]) }))
    await expect(page.getByText('dif +1.4', { exact: true })).toBeVisible() // −0,4 + (−1) = −1,4 → "+1.4"
  })

  test('las rondas de 9 hoyos no entran a la tendencia: 10 de 18h planas + 3 de 9h muy bajas = "→ estable"', async ({
    page,
  }) => {
    const s = serie18([1, 1, 1, 1, 1, 1, 1, 1, 1, 1])
    for (const d of ['2026-03-15', '2026-03-22', '2026-03-29']) {
      s.push({ played_at: d, delta_vs_handicap_expected: -5, holes_played: 9 })
    }
    await abrirConRespuesta(page, payload({ currentHandicap: 12, targetHandicap: 9, serie: s }))
    // Si las 9h entraran a la tendencia, las últimas 5 bajarían ~3,6 golpes y diría "↓ mejorando".
    await expect(page.getByText('→ estable')).toBeVisible()
    await expect(page.getByText('↓ mejorando')).toHaveCount(0)
    await expect(page.getByText('Última ronda · 9 hoyos')).toBeVisible()
    await expect(page.getByText('dif 7.0', { exact: true })).toBeVisible() // −5 + 12
  })

  test('con menos de 3 rondas de 18h la tendencia usa todas (jugador de 9 hoyos)', async ({ page }) => {
    // 2 de 18h + 10 de 9h bajando: con < 3 de 18h la app toma todas las rondas y la bajada sí se anuncia.
    const s = serie18([3, 3])
    const nueves = [3, 3, 3, 3, 3, -1, -1, -1, -1, -1]
    nueves.forEach((d, i) =>
      s.push({ played_at: `2026-04-${String(i + 1).padStart(2, '0')}`, delta_vs_handicap_expected: d, holes_played: 9 }),
    )
    await abrirConRespuesta(page, payload({ currentHandicap: 15, targetHandicap: 12, serie: s }))
    await expect(page.getByText('↓ mejorando')).toBeVisible()
  })
})

test.describe('Coach progreso — foco (respuesta fijada)', () => {
  test('foco con evidencia: título, frase humana y acción de la semana', async ({ page }) => {
    await abrirConRespuesta(
      page,
      payload({
        focus: {
          kind: 'focus',
          label: 'Cortar la espiral de bogeys',
          accion: 'Después de un bogey, juega el hoyo siguiente al centro del green.',
          evidencia: { spiral_rate: 0.42 },
        },
      }),
    )
    await expect(page.getByText('Tu foco ahora')).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Cortar la espiral de bogeys' })).toBeVisible()
    await expect(page.getByText('42% de tus bogeys arrastran a otro bogey o peor.')).toBeVisible()
    await expect(page.getByText('Esta semana')).toBeVisible()
    await expect(page.getByText('Después de un bogey, juega el hoyo siguiente al centro del green.')).toBeVisible()
    // Cero claves crudas de la evidencia.
    await expect(page.locator('body')).not.toContainText('spiral_rate')
  })

  test('foco front/back: la diferencia va hacia el lado que es peor', async ({ page }) => {
    await abrirConRespuesta(
      page,
      payload({ focus: { kind: 'focus', label: 'El back nine', evidencia: { front9_avg: 44, back9_avg: 47.5 } } }),
    )
    await expect(page.getByText('Tu back nine promedia 3.5 golpes más que tu front nine.')).toBeVisible()
  })

  test('sin rondas suficientes: fallback cold_start sin inventar foco', async ({ page }) => {
    await abrirConRespuesta(page, payload({ focus: { kind: 'fallback', reason: 'cold_start' } }))
    await expect(page.getByText('Todavía no tengo un foco claro para darte.')).toBeVisible()
    await expect(page.getByText(/Me faltan rondas para leer un patrón real/)).toBeVisible()
    await expect(page.getByText('Tu foco ahora')).toHaveCount(0)
  })
})

test.describe('Coach progreso — error y reintento', () => {
  test('la API falla: mensaje claro, y "Reintentar" vuelve a pedir y muestra los datos', async ({ page }) => {
    let llamadas = 0
    // Falla hasta que se toca "Reintentar" (robusto a un doble montaje de efectos en next dev).
    let fallar = true
    await page.route(API, (route) => {
      llamadas += 1
      if (fallar) {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Error interno del servidor' }),
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload({ currentHandicap: 11.2, targetHandicap: 9 })),
      })
    })
    await page.goto(PATH, { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('No pude cargar tu progreso')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Error interno del servidor')).toBeVisible()
    const boton = page.getByRole('button', { name: 'Reintentar' })
    await expect(boton).toBeVisible()
    const caja = await boton.boundingBox()
    expect(caja?.height ?? 0, 'Reintentar ≥ 44 px (uso con guante)').toBeGreaterThanOrEqual(44)

    const antes = llamadas
    fallar = false
    await boton.click()
    await expect(page.getByRole('heading', { name: 'La bajada hacia tu meta' })).toBeVisible()
    await expect(tarjetaMeta(page)).toContainText('2.2 puntos para tu objetivo')
    expect(llamadas).toBeGreaterThan(antes)
  })
})

for (const tema of ['light', 'dark'] as const) {
  test.describe(`Coach progreso — contraste en modo ${tema}`, () => {
    test(`título, "Hoy", "Meta" y la distancia se leen sobre su fondo (WCAG AA ≥ 4.5) en ${tema}`, async ({ page }) => {
      await page.addInitScript((t) => {
        try {
          localStorage.setItem('golfers-theme', t)
        } catch {}
      }, tema)
      await abrirConRespuesta(page, payload({ currentHandicap: 12.4, targetHandicap: 9 }))
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(tema)

      const medidas = await page.evaluate(() => {
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
        const lum = (c: string) => {
          const [r, g, b] = rgb(c).map((v) => {
            const s = v / 255
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        /** Primer fondo opaco hacia arriba (compositar alpha no hace falta: la tarjeta usa --bg-surface sólido). */
        const fondo = (el: Element | null): string => {
          for (let e = el; e; e = e.parentElement) {
            const c = getComputedStyle(e).backgroundColor
            const a = rgb(c)
            if (a.length >= 3 && (a.length === 3 || a[3] > 0.95)) return c
          }
          return 'rgb(255, 255, 255)'
        }
        const contraste = (el: Element) => {
          const l1 = lum(getComputedStyle(el).color)
          const l2 = lum(fondo(el))
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        }
        const exacto = (t: string) => Array.from(document.querySelectorAll('div')).find((d) => d.textContent === t)!
        return {
          titulo: contraste(document.querySelector('h1')!),
          numeroHoy: contraste(exacto('12.4')),
          rotuloHoy: contraste(exacto('Hoy')),
          // El rótulo «Meta» (12 px) usa el mismo token que el número de la meta: si pasa a 4.5, pasan los dos.
          rotuloMeta: contraste(exacto('Meta')),
          // «3.4 puntos para tu objetivo» es un <span> (texto 12 px en --text-2), no un div.
          distancia: contraste(
            Array.from(document.querySelectorAll('span')).find((d) => d.textContent === '3.4 puntos para tu objetivo')!,
          ),
        }
      })
      expect(medidas.titulo, 'h1 «La bajada hacia tu meta»').toBeGreaterThanOrEqual(4.5)
      expect(medidas.numeroHoy, 'número de «Hoy»').toBeGreaterThanOrEqual(4.5)
      expect(medidas.rotuloHoy, 'rótulo «Hoy» 12 px').toBeGreaterThanOrEqual(4.5)
      expect(medidas.rotuloMeta, 'rótulo «Meta» 12 px').toBeGreaterThanOrEqual(4.5)
      expect(medidas.distancia, 'distancia a la meta').toBeGreaterThanOrEqual(4.5)
    })
  })
}
