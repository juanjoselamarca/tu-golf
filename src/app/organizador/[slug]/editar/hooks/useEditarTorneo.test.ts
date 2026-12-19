// Funciones puras del hook de «Editar torneo» (revisión Fable #1085, P2-2: nunca un código crudo en pantalla).
import { describe, it, expect, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { avisoDeTees, hcpPctQueViaja, loGuardado, mensajeDelRechazo, type TorneoParaEditar } from './useEditarTorneo'
import { hcpPctAlAbrir } from './config-de-la-edicion'

describe('mensajeDelRechazo', () => {
  it('manda el mensaje del servidor', () => expect(mensajeDelRechazo(409, 'El torneo cambió de estado, recarga la página.')).toBe('El torneo cambió de estado, recarga la página.'))
  it('429 sin mensaje: texto propio, no «rate_limited»', () => {
    const m = mensajeDelRechazo(429, undefined)
    expect(m).toMatch(/Espera unos minutos/)
    expect(m).not.toMatch(/rate_limited/)
  })
  it('400 sin mensaje: texto propio, no «invalid_body»', () => expect(mensajeDelRechazo(400, undefined)).toMatch(/Revisa el formulario/))
  it('otro estado: el genérico', () => expect(mensajeDelRechazo(500, undefined)).toMatch(/No se guardó/))
})

describe('avisoDeTees', () => {
  it('0: nada que avisar', () => expect(avisoDeTees(0)).toBeNull())
  it('null: no se pudo revisar', () => expect(avisoDeTees(null)).toMatch(/No pudimos revisar/))
  it('singular y plural', () => {
    expect(avisoDeTees(1)).toMatch(/1 jugador /)
    expect(avisoDeTees(3)).toMatch(/3 jugadores/)
  })
})

describe('hcpPctAlAbrir / hcpPctQueViaja', () => {
  it('abre con el guardado; sin valor o fuera de las opciones, con 100 (así juega)', () => {
    expect(hcpPctAlAbrir(85)).toBe(85)
    expect(hcpPctAlAbrir(null)).toBe(100)
    expect(hcpPctAlAbrir(60)).toBe(100)
  })
  it('viaja siempre que se vea (idempotente: no depende de lo que el cliente cree guardado); si no se ve, nunca', () => {
    expect(hcpPctQueViaja({ seVe: true, elegido: 85 })).toBe(85)
    expect(hcpPctQueViaja({ seVe: true, elegido: 100 })).toBe(100)
    expect(hcpPctQueViaja({ seVe: false, elegido: 85 })).toBeUndefined()
  })
})

describe('loGuardado: la ficha del aviso sale del catálogo, con el criterio de la pantalla', () => {
  const ficha = (id: string, nombre: string, club: number) => ({ id, nombre, fuente: 'fedegolf', fedegolfClubId: club })
  const torneo = (id: string, nombre: string) => ({
    date_start: '2026-12-28', hole_count: 9, hoyo_inicio: 10, format: 'scramble', modo_juego: 'neto', hcp_pct: 100,
    first_tee_time: null, courses: { id, nombre },
  }) as unknown as TorneoParaEditar

  it('Rocas combinado: el club y los dos nueves', () => {
    const r = (id: string, rec: string) => ficha(id, `C.G. Rocas De Santo Domingo - ${rec} (VARONES)`, 17)
    const rocas = [r('ab', 'Azul - Blanca'), r('ba', 'Blanca - Azul')]
    expect(loGuardado(torneo('ba', rocas[1].nombre), rocas)).toMatchObject({ clubIdFedegolf: 17, nuevesCombinados: { ida: 'Blanca', vuelta: 'Azul' } })
  })

  it('Marbella «Pacifico Norte - Sur» no arma juego de nueves: sin nueves', () => {
    const m = (id: string, rec: string) => ficha(id, `Marbella C.C. - ${rec} (VARONES)`, 20)
    const marbella = [m('m1', 'Andes Pro - Pacifico Norte'), m('m2', 'Pacifico Norte - Sur'), m('m3', 'Pacifico Sur - Andes Pro')]
    expect(loGuardado(torneo('m2', marbella[1].nombre), marbella)).toMatchObject({ clubIdFedegolf: 20, nuevesCombinados: null })
  })
})
