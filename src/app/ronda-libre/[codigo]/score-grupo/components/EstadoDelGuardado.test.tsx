import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ANCHO_DEL_ESTADO, EstadoDelGuardado, detalleDelGuardado, envioDeTarjeta, vistaDeUnaTarjeta, vistaDelGuardado, type EnvioDeTarjeta, type MotorConEnvio } from './EstadoDelGuardado'

afterEach(cleanup)

const tarjeta = (cambios: Partial<EnvioDeTarjeta> = {}): EnvioDeTarjeta => ({
  id: 'A', estado: 'idle', conexion: 'ok', sinEnviar: false, porEnviar: false, sinSesion: false, rondaCerrada: false, anota: true, rechazada: false, ...cambios,
})
const SENAL = 'Sin señal. Tus golpes quedan en este teléfono y se envían solos cuando vuelva la señal.'
const SIN_ENVIAR = 'Sin enviar. Tus golpes quedan en este teléfono y se envían solos.'

describe('vistaDeUnaTarjeta', () => {
  it('pendientes con sesión y ronda abierta: la promesa de la señal', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ sinEnviar: true, estado: 'saving' }), false)).toBe('sin_enviar')
  })
  it('«Sin señal» solo cuando de verdad falta la red; pendientes con red buena son «Sin enviar» (Fable #1026 P2-2)', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ sinEnviar: true }), false, true)).toBe('sin_senal')
    expect(vistaDeUnaTarjeta(tarjeta({ sinEnviar: true, conexion: 'sin_conexion' }), false)).toBe('sin_senal')
    expect(vistaDeUnaTarjeta(tarjeta({ sinEnviar: true }), false, false)).toBe('sin_enviar')
    expect(vistaDeUnaTarjeta(tarjeta(), false, true)).toBe('sin_senal')
  })
  it('un rechazo firme (P0004) sin red NO promete «se envían solos»: quedan en el teléfono (Fable #1026 P1-1)', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ rechazada: true }), false, true)).toBe('en_el_telefono')
    expect(vistaDeUnaTarjeta(tarjeta({ rechazada: true, conexion: 'sin_conexion' }), false)).toBe('en_el_telefono')
    // Un error transitorio sin red sí es «sin señal»: se reintenta solo.
    expect(vistaDeUnaTarjeta(tarjeta({ estado: 'error' }), false, true)).toBe('sin_senal')
  })
  it('sin sesión (con señal o al abrir así): pide iniciar sesión, no promete la señal', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ sinSesion: true, sinEnviar: true }), false)).toBe('sin_sesion')
    expect(vistaDeUnaTarjeta(tarjeta({ sinSesion: true, estado: 'error' }), false)).toBe('sin_sesion')
    expect(vistaDeUnaTarjeta(tarjeta({ sinSesion: true, porEnviar: true }), false)).toBe('sin_sesion')
  })
  it('ronda cerrada (P0002, no se reintenta): con pendientes dice que quedan en el teléfono; sin pendientes, nada', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ rondaCerrada: true, sinEnviar: true, estado: 'error' }), false)).toBe('ronda_cerrada')
    expect(vistaDeUnaTarjeta(tarjeta({ rondaCerrada: true, estado: 'error' }), true)).toBeNull()
  })
  it('rechazo firme (P0004: error sin pendientes): quedan en el teléfono, sin promesa', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ estado: 'error' }), true)).toBe('en_el_telefono')
  })
  it('rechazo firme vigente (P0004 en el hoyo 3) gana a un «saved» posterior (hoyo 4) y a «enviando»', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ rechazada: true, estado: 'saved' }), true)).toBe('en_el_telefono')
    expect(vistaDeUnaTarjeta(tarjeta({ rechazada: true, porEnviar: true }), true)).toBe('en_el_telefono')
  })
  it('recién anotados que aún no salen: «enviando», nunca nada entre ✓ y ↑', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ porEnviar: true }), true)).toBe('enviando')
    expect(vistaDeUnaTarjeta(tarjeta({ estado: 'saving' }), false)).toBe('enviando')
  })
  it('«guardado» solo tras un envío aceptado y con la tarjeta en este teléfono', () => {
    expect(vistaDeUnaTarjeta(tarjeta({ estado: 'saved' }), false)).toBe('guardado')
    expect(vistaDeUnaTarjeta(tarjeta(), true)).toBe('guardado')
    expect(vistaDeUnaTarjeta(tarjeta(), false)).toBeNull()
    expect(vistaDeUnaTarjeta(tarjeta({ anota: false }), true)).toBeNull()
  })
})

describe('vistaDelGuardado (varias tarjetas: la salida)', () => {
  it('dice la peor; un match con la ronda cerrada y nada pendiente no deja el ícono en «Sin enviar»', () => {
    const cerrada = tarjeta({ id: 'M3', rondaCerrada: true, estado: 'error' })
    const ok = tarjeta({ id: 'M4', estado: 'saved' })
    expect(vistaDelGuardado([cerrada, ok], new Set())).toBe('guardado')
    expect(vistaDelGuardado([ok, tarjeta({ id: 'M3', sinEnviar: true })], new Set())).toBe('sin_enviar')
    expect(vistaDelGuardado([tarjeta({ id: 'M3', sinEnviar: true }), tarjeta({ id: 'M4', sinSesion: true, sinEnviar: true })], new Set())).toBe('sin_sesion')
  })
  it('sin red: el rechazo firme del Match 3 no lo tapa el «Sin señal» del Match 4 limpio (Fable #1026 P2-1)', () => {
    const m3 = tarjeta({ id: 'M3', nombre: 'Match 3', rechazada: true })
    const m4 = tarjeta({ id: 'M4', nombre: 'Match 4' })
    expect(vistaDelGuardado([m3, m4], new Set(), true)).toBe('en_el_telefono')
    expect(detalleDelGuardado('en_el_telefono', [m3, m4], new Set(), true)).toBe('Match 3: tus golpes quedan en este teléfono.')
    // Aunque el Match 4 tenga golpes por subir: esos se envían solos; el rojo del Match 3 no (revisión Fable 09-dic).
    expect(vistaDelGuardado([m3, tarjeta({ id: 'M4', sinEnviar: true })], new Set(), true)).toBe('en_el_telefono')
    // Una ronda cerrada de otra tarjeta tampoco se tapa.
    expect(vistaDelGuardado([tarjeta({ id: 'M3', rondaCerrada: true, sinEnviar: true }), m4], new Set(), true)).toBe('ronda_cerrada')
  })
})

describe('detalleDelGuardado (la salida nombra la tarjeta del problema)', () => {
  const m3 = tarjeta({ id: 'M3', nombre: 'Match 3', rondaCerrada: true, sinEnviar: true, estado: 'error' })
  const m4 = tarjeta({ id: 'M4', nombre: 'Match 4', estado: 'saved' })
  it('con varias tarjetas y el problema en una, la nombra', () => {
    expect(detalleDelGuardado('ronda_cerrada', [m3, m4], new Set()))
      .toBe('Match 3: la ronda ya está cerrada. Tus golpes quedan en este teléfono.')
  })
  it('varias con el mismo problema: las nombra todas; si es de todas, no nombra', () => {
    const m5 = tarjeta({ id: 'M5', nombre: 'Match 5', sinEnviar: true })
    const m6 = tarjeta({ id: 'M6', nombre: 'Match 6', sinEnviar: true })
    expect(detalleDelGuardado('sin_enviar', [m5, m6, m4], new Set())).toMatch(/^Match 5 y Match 6: tus golpes quedan/)
    expect(detalleDelGuardado('sin_enviar', [m5, m6], new Set())).toMatch(/^Tus golpes quedan/)
  })
  it('dos tarjetas con el mismo nombre (dos «Match» sin número): no nombra a ninguna, para no nombrar la equivocada', () => {
    const a = tarjeta({ id: 'A', nombre: 'Match', rondaCerrada: true, sinEnviar: true })
    const b = tarjeta({ id: 'B', nombre: 'Match', estado: 'saved' })
    expect(detalleDelGuardado('ronda_cerrada', [a, b], new Set())).toBe('La ronda ya está cerrada. Tus golpes quedan en este teléfono.')
  })
  it('una sola tarjeta (vista de grupo) o «guardado»: sin nombre', () => {
    expect(detalleDelGuardado('ronda_cerrada', [m3], new Set())).toBe('La ronda ya está cerrada. Tus golpes quedan en este teléfono.')
    expect(detalleDelGuardado('guardado', [m3, m4], new Set())).toBe('Tus golpes ya están en el servidor.')
  })
  it('en pantalla: el ícono de la salida dice qué match', () => {
    render(<EstadoDelGuardado tarjetas={[m3, m4]} />)
    expect(screen.getByTestId('estado-del-guardado').getAttribute('aria-label'))
      .toBe('No enviado. Match 3: la ronda ya está cerrada. Tus golpes quedan en este teléfono.')
  })
})

describe('envioDeTarjeta: la traducción del motor', () => {
  const motor = (c: Partial<MotorConEnvio> = {}): MotorConEnvio => ({
    codigo: 'ABC', saveStatus: 'idle', pendienteDeEnvio: false, hasUnsaved: false, conexion: 'ok', sesionPerdida: false,
    rondaCerrada: false, rechazoFirmeVigente: false, tarjeta: { estado: 'anota' }, ...c,
  })
  it('sin sesión = el predicado de la franja (abierta sin sesión o perdida en plena ronda)', () => {
    expect(envioDeTarjeta(motor({ conexion: 'sin_sesion' })).sinSesion).toBe(true)
    expect(envioDeTarjeta(motor({ sesionPerdida: true })).sinSesion).toBe(true)
    expect(envioDeTarjeta(motor({ conexion: 'sin_conexion' })).sinSesion).toBe(false)
  })
  it('lleva cada campo del motor', () => {
    expect(envioDeTarjeta(motor({ saveStatus: 'saving', pendienteDeEnvio: true, hasUnsaved: true, rondaCerrada: true, rechazoFirmeVigente: true, tarjeta: { estado: 'desactivado' } })))
      .toEqual({ id: 'ABC', estado: 'saving', conexion: 'ok', sinEnviar: true, porEnviar: true, sinSesion: false, rondaCerrada: true, anota: false, rechazada: true })
  })
})

describe('EstadoDelGuardado', () => {
  it('el hueco está siempre, aunque no haya rótulo (el encabezado no se corre)', () => {
    const { container } = render(<EstadoDelGuardado tarjetas={[tarjeta()]} />)
    const hueco = container.firstElementChild as HTMLElement
    expect(hueco.style.width).toBe(ANCHO_DEL_ESTADO)
    expect(hueco.style.height).toBe('44px')
    expect(screen.queryByTestId('estado-del-guardado')).toBeNull()
  })

  it('tras guardar sigue diciendo «Guardado» cuando el hook vuelve a reposo, con nombre y no solo color', () => {
    const { rerender } = render(<EstadoDelGuardado tarjetas={[tarjeta({ estado: 'saved' })]} />)
    rerender(<EstadoDelGuardado tarjetas={[tarjeta()]} />)
    const b = screen.getByTestId('estado-del-guardado')
    expect(b.dataset.vista).toBe('guardado')
    expect(b.getAttribute('aria-label')).toBe('Guardado. Tus golpes ya están en el servidor.')
    // En palabras a la vista, no un ícono de nube (simulación LB 9-dic).
    expect(b.textContent).toBe('Guardado')
    expect(b.querySelectorAll('svg')).toHaveLength(1)
    expect(parseInt(b.style.width, 10)).toBeGreaterThanOrEqual(44)
    expect(parseInt(b.style.height, 10)).toBeGreaterThanOrEqual(44)
  })

  it('un error o una tarjeta ajena bajan el «ya guardó»: no vuelve a decir «en el servidor»', () => {
    const { rerender } = render(<EstadoDelGuardado tarjetas={[tarjeta({ estado: 'saved' })]} />)
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ estado: 'error' })]} />)
    rerender(<EstadoDelGuardado tarjetas={[tarjeta()]} />)
    expect(screen.queryByTestId('estado-del-guardado')).toBeNull()

    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ estado: 'saved' })]} />)
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ anota: false })]} />)
    rerender(<EstadoDelGuardado tarjetas={[tarjeta()]} />)
    expect(screen.queryByTestId('estado-del-guardado')).toBeNull()
  })

  it('sin señal: el globo se abre solo al perderla (reemplaza a la franja), dice en palabras qué pasa y se cierra al tocar', () => {
    const { rerender } = render(<EstadoDelGuardado tarjetas={[tarjeta({ estado: 'saved' })]} />)
    expect(screen.queryByRole('note')).toBeNull()
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ sinEnviar: true, conexion: 'sin_conexion' })]} />)
    expect(screen.getByRole('note').textContent).toBe(SENAL)
    expect(screen.getByTestId('estado-del-guardado').dataset.vista).toBe('sin_senal')
    // Círculo dorado sólido con la nube blanca (v26).
    expect(screen.getByTestId('estado-del-guardado').textContent).toBe('Sin señal')
    expect(screen.getByTestId('estado-del-guardado-rotulo').style.border).toContain('var(--status-warn-fg)')
    fireEvent.click(screen.getByTestId('estado-del-guardado'))
    expect(screen.queryByRole('note')).toBeNull()
    // Sigue sin señal en el render siguiente: no se vuelve a abrir solo (no persigue al anotador hoyo a hoyo).
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ sinEnviar: true, porEnviar: true, conexion: 'sin_conexion' })]} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('con red buena y golpes pendientes dice «Sin enviar», no culpa a la señal; entre «Sin enviar» y «Sin señal» no se reabre', () => {
    const { rerender } = render(<EstadoDelGuardado tarjetas={[tarjeta({ sinEnviar: true })]} />)
    expect(screen.getByRole('note').textContent).toBe(SIN_ENVIAR)
    fireEvent.click(screen.getByTestId('estado-del-guardado'))
    expect(screen.queryByRole('note')).toBeNull()
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ sinEnviar: true, conexion: 'sin_conexion' })]} />)
    expect(screen.getByTestId('estado-del-guardado').dataset.vista).toBe('sin_senal')
    expect(screen.queryByRole('note')).toBeNull()
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ sinEnviar: true })]} />)
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('cuando cambia la promesa (de «Sin señal» a un rechazo firme, y de vuelta) el globo se reabre', () => {
    const { rerender } = render(<EstadoDelGuardado tarjetas={[tarjeta({ conexion: 'sin_conexion' })]} />)
    fireEvent.click(screen.getByTestId('estado-del-guardado'))
    expect(screen.queryByRole('note')).toBeNull()
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ rechazada: true, conexion: 'sin_conexion' })]} />)
    expect(screen.getByRole('note').textContent).toBe('No enviado. Tus golpes quedan en este teléfono.')
    fireEvent.click(screen.getByTestId('estado-del-guardado'))
    rerender(<EstadoDelGuardado tarjetas={[tarjeta({ conexion: 'sin_conexion' })]} />)
    expect(screen.getByRole('note').textContent).toBe(SENAL)
  })

  it('un envío que falló por red, sin golpes pendientes, también es «Sin señal» (el mismo predicado que la franja)', () => {
    render(<EstadoDelGuardado tarjetas={[tarjeta({ conexion: 'sin_conexion' })]} />)
    expect(screen.getByTestId('estado-del-guardado').dataset.vista).toBe('sin_senal')
    expect(screen.getByRole('note').textContent).toBe(SENAL)
  })

  it('sin sesión, ronda cerrada y rechazo firme: el detalle no promete la señal', () => {
    const casos: [Partial<EnvioDeTarjeta>, string][] = [
      [{ sinSesion: true, sinEnviar: true }, 'No enviado. Tus golpes quedan en este teléfono. Inicia sesión para enviarlos.'],
      [{ rondaCerrada: true, sinEnviar: true, estado: 'error' }, 'No enviado. La ronda ya está cerrada. Tus golpes quedan en este teléfono.'],
      [{ estado: 'error' }, 'No enviado. Tus golpes quedan en este teléfono.'],
    ]
    for (const [c, texto] of casos) {
      render(<EstadoDelGuardado tarjetas={[tarjeta(c)]} />)
      expect(screen.getByRole('note').textContent).toBe(texto)
      expect(texto).not.toContain('señal')
      cleanup()
    }
  })

  it('«Enviando…» no lleva un punto de más', () => {
    render(<EstadoDelGuardado tarjetas={[tarjeta({ porEnviar: true })]} />)
    expect(screen.getByTestId('estado-del-guardado').getAttribute('aria-label')).toBe('Enviando… Tus golpes se están enviando.')
    expect(screen.getByTestId('estado-del-guardado').textContent).toBe('Enviando…')
  })

  it('la explicación no atrapa toques y se cierra al tocar fuera', () => {
    render(<><button type="button">Hoyo 2</button><EstadoDelGuardado tarjetas={[tarjeta({ sinEnviar: true })]} /></>)
    expect(screen.getByRole('note').style.pointerEvents).toBe('none')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Hoyo 2' }))
    expect(screen.queryByRole('note')).toBeNull()
  })
})
