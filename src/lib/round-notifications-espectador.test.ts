/**
 * showSpectatorNotification — el aviso local del espectador (app abierta,
 * botón "Seguir" y marcador) obedece la misma condición que el push del
 * servidor: una ronda en curso no se avisa hasta que todo el grupo cierra un
 * hoyo (23-oct-2026: "Por comenzar · Aún sin puntajes" a las 10:05; LB Open,
 * 10-dic-2026: un resumen por hoyo, no uno por jugador).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
vi.mock('./push-notifications', () => ({
  isPushSupported: () => true,
  getNotifPrefs: () => ({ enabled: true, spectator: true, player: true }),
  setNotifPrefs: vi.fn(),
  ensurePushSubscription: vi.fn(),
  getCurrentPushSubscription: vi.fn(),
}))

import { showSpectatorNotification, type SpectatorPlayer } from './round-notifications'

const postMessage = vi.fn()
const p = (nombre: string, holesCompleted: number): SpectatorPlayer => ({ nombre, vsPar: 0, holesCompleted, totalHoles: 9 })
const base = { courseName: 'Club de Polo', codigo: '6665J4', totalHoles: 9, formato: null }

beforeEach(() => {
  postMessage.mockClear()
  vi.stubGlobal('Notification', { permission: 'granted' })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ active: { postMessage } }) },
  })
})

describe('showSpectatorNotification — primer aviso con el primer hoyo cerrado por el grupo', () => {
  it('al seguir una ronda sin puntajes NO muestra nada: sólo retira un aviso anterior de esa ronda (si lo había)', async () => {
    await showSpectatorNotification({ ...base, hoyosCerrados: 0, players: [p('Alberto Chadwick', 0), p('Papa', 0)] })
    expect(postMessage).toHaveBeenCalledTimes(1)
    expect(postMessage.mock.calls[0][0]).toEqual({ type: 'CLEAR_NOTIFICATION', payload: { tag: 'golfers-spectator-6665J4' } })
    expect(postMessage.mock.calls.some(c => c[0].type === 'SHOW_NOTIFICATION')).toBe(false)
  })

  it('el anotador borró el único puntaje → el aviso con "Thru 1" se retira en vez de quedar mintiendo', async () => {
    await showSpectatorNotification({ ...base, hoyosCerrados: 1, players: [p('Alberto Chadwick', 1)] })
    await showSpectatorNotification({ ...base, hoyosCerrados: 0, players: [p('Alberto Chadwick', 0)] })
    expect(postMessage.mock.calls.map(c => c[0].type)).toEqual(['SHOW_NOTIFICATION', 'CLEAR_NOTIFICATION'])
  })

  it('un jugador terminó el hoyo y el otro no: todavía no avisa', async () => {
    await showSpectatorNotification({ ...base, hoyosCerrados: 0, players: [p('Alberto Chadwick', 1), p('Papa', 0)] })
    expect(postMessage.mock.calls.some(c => c[0].type === 'SHOW_NOTIFICATION')).toBe(false)
  })

  it('con el primer hoyo cerrado por todo el grupo sí avisa, con el avance real', async () => {
    await showSpectatorNotification({ ...base, hoyosCerrados: 1, players: [p('Alberto Chadwick', 1), p('Papa', 1)] })
    expect(postMessage).toHaveBeenCalledTimes(1)
    const payload = postMessage.mock.calls[0][0].payload
    expect(payload.title).toBe('Club de Polo · Thru 1')
    expect(payload.body).not.toContain('Aún sin puntajes')
  })

  it('shared ball: shows nothing and clears nothing, each team has its own notification from the server', async () => {
    for (const formato of ['scramble', 'foursome']) {
      await showSpectatorNotification({ ...base, formato, hoyosCerrados: 0, players: [] })
      await showSpectatorNotification({ ...base, formato, hoyosCerrados: 3, players: [p('Alberto Chadwick', 3)], finished: true })
    }
    expect(postMessage).not.toHaveBeenCalled()
  })

  it('el resultado final sale aunque no haya puntajes', async () => {
    await showSpectatorNotification({ ...base, hoyosCerrados: 0, players: [p('Alberto Chadwick', 0)], finished: true })
    expect(postMessage).toHaveBeenCalledTimes(1)
    expect(postMessage.mock.calls[0][0].payload.finished).toBe(true)
  })
})
