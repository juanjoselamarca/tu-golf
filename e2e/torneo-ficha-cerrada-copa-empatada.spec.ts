import { test, expect } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { PAR_LEONES } from './helpers/simulacion-lb/oraculo'
import {
  abrirComoEspectador, cerrarComoElComite, iniciarDesdeElPanel, limpiarTorneos, plano, sembrarTorneoAbierto,
  tarjetasDelTorneo, type CopaApi, type Sembrado,
} from './helpers/torneo-por-grupos'

/** La copa de /api/torneo/[slug]/live con lo que dice si está decidida (el tipo del helper trae lo básico). */
type CopaDecidida = CopaApi & {
  sinMarcador: unknown[]
  marcador: CopaApi['marcador'] & { sinEmpezar: number; puntosEnJuego: number; puntosParaGanar: number; decidida: 'A' | 'B' | 'empate' | null }
}

/**
 * Copa Ryder (match play neto a 9 hoyos, Junior vs Senior) que termina EMPATADA 1½–1½, cerrada por el comité con la
 * acción real (`close_tournament` de /api/game). El caso que `torneo-ficha-cerrada-copa-y-scramble` no cubre: ahí
 * Junior gana 2–1 y ningún match queda AS.
 *
 * Lo que tiene que pasar con una copa empatada:
 *  - La API la da por decidida como `empate` (no `null`: los tres matches terminaron) con ½ punto por lado del match AS.
 *  - La ficha `/torneo/[slug]` dice «Resultado final» y «Copa empatada», con 1½ y 1½ en las tiras: nunca un ganador
 *    («… gana la copa»), ni «Copa sin definir», ni un podio o una tabla individual por gross (un ganador falso).
 *  - El match AS dice «Empate» y reparte «½ y ½»; los otros dos dicen quién ganó.
 *
 * Los tres matches se juegan entre jugadores con el mismo índice, tee y género: nadie recibe golpes y el resultado neto
 * es el de los golpes anotados. Jugadores invitados sin cuenta (el cierre no escribe en el historial del usuario de
 * prueba); el organizador es el usuario de prueba. Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => {
  testUserId = await getTestUserId()
})

test.afterAll(async () => {
  await limpiarTorneos(torneos)
})

test.describe('Ficha cerrada — copa match play empatada 1½–1½', () => {
  test.describe.configure({ mode: 'serial' })
  let s: Sembrado
  const NOMBRE = 'E2E Ryder copa empatada'

  // Los Leones, ida: par 4 4 3 5 4 3 4 4 5.
  const PAR_IDA = Object.fromEntries(PAR_LEONES.slice(0, 9).map((p, i) => [i + 1, p])) as Record<number, number>
  const GOLPES: Record<string, Record<number, number>> = {
    // Match 1: Junior gana los 5 primeros → 5&4. 1 punto Junior.
    'E2E Junior Uno': { 1: 4, 2: 4, 3: 4, 4: 5, 5: 3 },
    'E2E Senior Uno': { 1: 5, 2: 5, 3: 5, 4: 6, 5: 4 },
    // Match 2: los dos hacen par en los 9 hoyos → AS al final. ½ punto para cada lado.
    'E2E Junior Dos': PAR_IDA,
    'E2E Senior Dos': PAR_IDA,
    // Match 3: Senior gana el 1 y el 2 y empatan del 3 al 8 → 2 arriba con 1 por jugar: 2&1. 1 punto Senior.
    'E2E Junior Tres': { 1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4 },
    'E2E Senior Tres': { 1: 3, 2: 3, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4 },
  }
  // Copa: Junior 1½ – Senior 1½. Vale 3 y se gana con 2: nadie llega, copa empatada.

  test('se inicia desde el panel, se juegan los tres matches y el comité cierra', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-empate',
      nombre: NOMBRE,
      formato: 'match_play',
      lados: ['Junior', 'Senior'],
      grupos: [
        { nombre: 'Match 1', jugadores: [{ nombre: 'E2E Junior Uno', indice: 10, lado: 0 }, { nombre: 'E2E Senior Uno', indice: 10, lado: 1 }] },
        { nombre: 'Match 2', jugadores: [{ nombre: 'E2E Junior Dos', indice: 15, lado: 0 }, { nombre: 'E2E Senior Dos', indice: 15, lado: 1 }] },
        { nombre: 'Match 3', jugadores: [{ nombre: 'E2E Junior Tres', indice: 5, lado: 0 }, { nombre: 'E2E Senior Tres', indice: 5, lado: 1 }] },
      ],
    })
    await iniciarDesdeElPanel(page, s, 6)

    const admin = adminClient()
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    expect(tarjetas.map(t => t.grupo)).toEqual(['Match 1', 'Match 2', 'Match 3'])
    for (const t of tarjetas) {
      for (const j of t.jugadores) {
        expect(GOLPES[j.nombre], `${j.nombre} tiene golpes en el guion`).toBeTruthy()
        const filas = await sinError(`golpes de ${j.nombre}`, admin.from('ronda_libre_jugadores').update({ scores: GOLPES[j.nombre] }).eq('ronda_id', t.rondaId).eq('nombre', j.nombre).select('id')) as unknown[]
        expect(filas, `${j.nombre}: una fila en su tarjeta`).toHaveLength(1)
      }
      await sinError('finalizar tarjeta', admin.from('rondas_libres').update({ estado: 'finalizada' }).eq('id', t.rondaId))
    }
    await cerrarComoElComite(page, s)
  })

  test('la API pública da la copa decidida como empate: 1½ – 1½, el match AS sin ganador', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del test anterior')
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
    try {
      await expect(async () => {
        const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
        expect(res.status()).toBe(200)
        const copa = (await res.json() as { copa?: CopaDecidida }).copa
        expect(copa, 'la respuesta trae la copa').toBeTruthy()
        expect(copa!.sinMarcador).toEqual([])
        const m = copa!.marcador!
        expect([m.oficial.A, m.oficial.B], 'oficial: 1 + ½ por lado').toEqual([1.5, 1.5])
        expect({ cerrados: m.cerrados, enJuego: m.enJuego, sinEmpezar: m.sinEmpezar }).toEqual({ cerrados: 3, enJuego: 0, sinEmpezar: 0 })
        // Terminada y nadie llegó a 2: decidida como empate, no «sin definir» (null).
        expect([m.puntosEnJuego, m.puntosParaGanar, m.decidida]).toEqual([3, 2, 'empate'])
        expect(copa!.matches.map(x => x.estado)).toEqual(['cerrado', 'cerrado', 'cerrado'])
        const porGrupo = Object.fromEntries(copa!.matches.map(x => [x.grupo, x]))
        expect(porGrupo['Match 2'].lider, 'el match AS no tiene ganador').toBeNull()
        expect(porGrupo['Match 1'].lider, 'Match 1 tiene ganador').not.toBeNull()
        expect(porGrupo['Match 3'].lider, 'Match 3 tiene ganador').not.toBeNull()
        expect(porGrupo['Match 1'].marcador.replace(/\s+/g, '').toUpperCase()).toBe('5&4')
        expect(porGrupo['Match 3'].marcador.replace(/\s+/g, '').toUpperCase()).toBe('2&1')
      }).toPass({ timeout: 45_000 })
    } finally {
      await ctx.close()
    }
  })

  test('el espectador sin cuenta ve «Copa empatada» 1½ a 1½, sin ganador, podio ni tabla individual', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del test anterior')
    const { ctx, page, errores } = await abrirComoEspectador(browser, baseURL, `/torneo/${s.slug}`)
    try {
      expect(page.url()).not.toContain('/login')
      const resultado = page.getByRole('region', { name: 'Resultado final' })
      await expect(resultado, 'copa empatada = definida: «Resultado final», no «Copa sin definir»').toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole('region', { name: 'Copa sin definir' })).toHaveCount(0)

      const marcador = resultado.getByRole('group', { name: 'Marcador de la copa' })
      await expect(marcador.getByLabel('Junior: 1½ puntos')).toBeVisible()
      await expect(marcador.getByLabel('Senior: 1½ puntos')).toBeVisible()
      await expect(marcador.getByText('Copa empatada', { exact: true })).toBeVisible()
      // Ningún ganador inventado, y cerrada: nada de proyecciones ni de «falta cerrar tarjetas».
      await expect(page.getByText(/gana la copa/i)).toHaveCount(0)
      await expect(resultado.getByText(/falta cerrar|Cierre proyectado/i)).toHaveCount(0)

      const matches = resultado.getByRole('list', { name: 'Matches' }).getByRole('listitem')
      await expect(matches).toHaveCount(3)
      const filas = (await matches.allInnerTexts()).map(plano)
      expect(filas[0], 'Match 1').toMatch(/Ganó 5\s?&\s?4/)
      expect(filas[1], 'Match 2: AS al final').toMatch(/Empate/)
      expect(filas[1], 'Match 2: medio punto a cada lado').toContain('½ y ½')
      expect(filas[1], 'Match 2: sin ganador').not.toMatch(/Ganó/)
      expect(filas[2], 'Match 3').toMatch(/Ganó 2\s?&\s?1/)
      for (const f of filas) {
        expect(f, 'con la tarjeta cerrada no queda nada por cerrar').not.toMatch(/Falta cerrar la tarjeta|Sin terminar/)
      }

      // Una copa cerrada se cuenta con la copa: ni podio ni tabla individual por gross.
      await expect(page.getByText('Podio', { exact: true })).toHaveCount(0)
      await expect(page.locator('main table tbody tr')).toHaveCount(0)
      expect(errores).toEqual([])
    } finally {
      await ctx.close()
    }
  })
})
