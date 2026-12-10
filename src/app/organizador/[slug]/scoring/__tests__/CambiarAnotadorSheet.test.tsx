// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { CambiarAnotadorSheet, GRACIA_CIERRE_HECHO_MS } from '../components/CambiarAnotadorSheet'
import { ADVERTENCIA_CON_ANOTADOR, ADVERTENCIA_SIN_ANOTADOR_FIJO, linkDeWhatsappAlAnotador, type UseCambiarAnotadorReturn } from '../hooks/useCambiarAnotador'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

afterEach(cleanup)

const ORG = 'u-org'
const tarjeta: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Grupo 1', teeTime: null, rondaId: 'r1', codigo: 'ABC', cerrada: false, esDemo: false,
  jugadores: ['Juan', 'Pedro'], cuentas: [{ userId: 'u-juan', nombre: 'Juan' }, { userId: 'u-pedro', nombre: 'Pedro' }],
  cuentasDeLaSalida: [{ userId: 'u-juan', nombre: 'Juan', grupo: null }, { userId: 'u-pedro', nombre: 'Pedro', grupo: null }],
  formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' },
}

/** Las opciones de la hoja (botones con aria-pressed dentro del grupo «Quién anota»). */
const opciones = () => within(screen.getByRole('group', { name: 'Quién anota' })).getAllByRole('button')

function cambio(p: Partial<UseCambiarAnotadorReturn> = {}): UseCambiarAnotadorReturn {
  return {
    tarjeta, elegido: null, envio: { estado: 'listo' },
    abrir: vi.fn(), cerrar: vi.fn(), elegir: vi.fn(), otro: null, elegirOtro: vi.fn(), motivoParaNoElegir: () => null, confirmar: vi.fn(async () => {}),
    ...p,
  }
}

describe('CambiarAnotadorSheet', () => {
  it('cerrada (sin tarjeta elegida) no muestra nada', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: null })} userId={ORG} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('ofrece Tomar la tarjeta y los jugadores con cuenta; el que anota no se puede elegir; explica qué pasa', () => {
    const c = cambio()
    render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
    expect(screen.getByRole('dialog', { name: 'Quién anota Grupo 1' })).toBeTruthy()
    expect(screen.getByText('Anota Juan')).toBeTruthy()
    const radios = opciones()
    expect(radios.map((r) => r.textContent)).toEqual(['Tomar la tarjetaAnotas y corriges tú.', 'JuanAnota ahora', 'Pedro'])
    expect((radios[1] as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(ADVERTENCIA_CON_ANOTADOR)).toBeTruthy()
    expect(ADVERTENCIA_CON_ANOTADOR).toBe('El teléfono que anotaba deja de anotar.')
    // Lo anotado sin señal todavía no le llega a nadie para revisar (PR4): la hoja no lo promete.
    expect(screen.queryByText(/sin señal/)).toBeNull()
    expect(radios.map((r) => r.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false'])
    const confirmar = screen.getByRole('button', { name: 'Elige quién anota' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    fireEvent.click(radios[2])
    expect(c.elegir).toHaveBeenCalledWith('u-pedro')
  })

  it('con el organizador elegido, el botón dice Tomar la tarjeta y confirma', () => {
    const c = cambio({ elegido: ORG })
    render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
    expect(opciones()[0].getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tomar la tarjeta' }))
    expect(c.confirmar).toHaveBeenCalledTimes(1)
  })

  it('con un jugador elegido: «Pasarle la tarjeta a Pedro»', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ elegido: 'u-pedro' })} userId={ORG} />)
    expect(screen.getByRole('button', { name: 'Pasarle la tarjeta a Pedro' })).toBeTruthy()
  })

  it('sin jugadores con cuenta: solo Tomar la tarjeta, y lo dice', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, cuentas: [], cuentasDeLaSalida: [], adminMode: false, anotador: null } })} userId={ORG} />)
    expect(opciones()).toHaveLength(1)
    expect(screen.getByText('Nadie más de la salida tiene cuenta en Golfers+.')).toBeTruthy()
    // Sin anotador fijo el cambio no se deshace: se advierte con el copy aprobado.
    expect(screen.getByText(ADVERTENCIA_SIN_ANOTADOR_FIJO)).toBeTruthy()
    expect(ADVERTENCIA_SIN_ANOTADOR_FIJO).toBe('Los jugadores dejan de anotar en sus teléfonos: desde ahora anota solo ese. Puedes pasarle la tarjeta a otra persona cuando quieras.')
    // Sin «No se puede deshacer» junto a «puedes pasarle la tarjeta»: se leía como contradicción (simulación LB 9-dic).
    expect(ADVERTENCIA_SIN_ANOTADOR_FIJO).not.toMatch(/no se puede deshacer/i)
    expect(screen.getByText('Anota cada jugador')).toBeTruthy()
  })

  it('enviando: las opciones se bloquean y el botón queda ocupado', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ elegido: ORG, envio: { estado: 'enviando' } })} userId={ORG} />)
    for (const r of opciones()) expect((r as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Tomar la tarjeta' }).getAttribute('aria-busy')).toBe('true')
  })

  it('aviso (otro cambio llegó antes) va dentro de la hoja', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ envio: { estado: 'aviso', mensaje: 'Otro cambio llegó antes. Revisa quién anota ahora.' } })} userId={ORG} />)
    expect(screen.getByRole('alert').textContent).toBe('Otro cambio llegó antes. Revisa quién anota ahora.')
  })

  it('si la tarjeta se cerró entre medio: el aviso, sin opciones ni botón de confirmar', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, cerrada: true }, envio: { estado: 'aviso', mensaje: 'Esta tarjeta ya se cerró.' } })} userId={ORG} />)
    expect(screen.getByRole('alert').textContent).toBe('Esta tarjeta ya se cerró.')
    expect(screen.queryByRole('group', { name: 'Quién anota' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy()
  })

  it('Ryder: ofrece al jugador del otro match de la salida y dice dónde juega', () => {
    const conOtro = { ...tarjeta, cuentasDeLaSalida: [...tarjeta.cuentasDeLaSalida, { userId: 'u-ana', nombre: 'Ana', grupo: 'Match 2' }] }
    const c = cambio({ tarjeta: conOtro, elegido: 'u-ana' })
    render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
    expect(opciones().map((o) => o.textContent)).toContain('AnaJuega en Match 2')
    expect(screen.getByRole('button', { name: 'Pasarle la tarjeta a Ana' })).toBeTruthy()
  })

  it('la opción marcada lleva punto de radio; la no marcada, borde visible al sol', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ elegido: 'u-pedro' })} userId={ORG} />)
    const [yo, , pedro] = opciones()
    expect(pedro.querySelector('[aria-hidden="true"] > span')).not.toBeNull()
    expect(yo.querySelector('[aria-hidden="true"] > span')).toBeNull()
    expect(yo.style.border).toContain('var(--text-3)')
  })

  it('nombres largos no rompen la hoja: el título y el botón cortan donde sea', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ elegido: 'u-pedro' })} userId={ORG} />)
    expect((screen.getByRole('heading') as HTMLElement).style.overflowWrap).toBe('anywhere')
    const texto = screen.getByText('Pasarle la tarjeta a Pedro')
    expect(texto.style.overflowWrap).toBe('anywhere')
  })

  it('con un nombre largo los botones que lo llevan crecen en alto (el h-14 fijo lo desbordaba), centrados y ≥56 px', () => {
    const largo = 'María José de las Mercedes Fernández-Larraín Undurraga'
    const t = { ...tarjeta, anotador: { userId: 'u-juan', nombre: largo }, cuentasDeLaSalida: [{ userId: 'u-juan', nombre: largo, grupo: null }, { userId: 'u-pedro', nombre: largo, grupo: null }] }
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: t })} userId={ORG} />)
    const link = screen.getByRole('link', { name: `Mandar link a ${largo} por WhatsApp` })
    cleanup()
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: t, elegido: 'u-pedro' })} userId={ORG} />)
    const boton = screen.getByRole('button', { name: `Pasarle la tarjeta a ${largo}` })
    for (const el of [link, boton]) {
      expect(el.style.height).toBe('auto')
      expect(el.style.minHeight).toBe('56px')
      expect(el.style.paddingTop).toBe('8px')
      expect(el.style.paddingBottom).toBe('8px')
      expect(el.style.textAlign).toBe('center')
    }
  })

  it('modo anotador sin anotador (cuenta borrada): «Nadie anota: elige anotador»', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, anotador: null } })} userId={ORG} />)
    expect(screen.getByText('Nadie anota: elige anotador')).toBeTruthy()
  })

  it('la advertencia va ARRIBA de la lista de candidatos (no queda bajo el scroll)', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, adminMode: false, anotador: null } })} userId={ORG} />)
    const advertencia = screen.getByText(ADVERTENCIA_SIN_ANOTADOR_FIJO)
    const lista = screen.getByRole('group', { name: 'Quién anota' })
    expect(advertencia.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('hecho: «Listo: ahora anota Pedro», Mandar link por WhatsApp abre wa.me y Cerrar cierra; sin la lista', () => {
    vi.useFakeTimers()
    try {
      const whatsapp = linkDeWhatsappAlAnotador('Pedro', 'Grupo 1', 'ABC')
      const c = cambio({ envio: { estado: 'hecho', nombre: 'Pedro', whatsapp } })
      render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
      expect(screen.getByRole('status').textContent).toBe('Listo: ahora anota Pedro')
      const link = screen.getByRole('link', { name: 'Mandar link por WhatsApp' })
      expect(link.getAttribute('href')).toBe(whatsapp)
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.className).toContain('h-14')
      expect(screen.queryByRole('group', { name: 'Quién anota' })).toBeNull()
      vi.advanceTimersByTime(GRACIA_CIERRE_HECHO_MS)
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      expect(c.cerrar).toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })

  it('hecho: los toques en Cerrar (o el fondo) del primer medio segundo no cierran; el foco va al título', () => {
    vi.useFakeTimers()
    try {
      const c = cambio({ elegido: 'u-pedro' })
      const { rerender } = render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
      const hecho = { ...c, elegido: null, envio: { estado: 'hecho' as const, nombre: 'Pedro', whatsapp: linkDeWhatsappAlAnotador('Pedro', 'Grupo 1', 'ABC') } }
      rerender(<CambiarAnotadorSheet cambio={hecho} userId={ORG} />)
      expect(document.activeElement?.textContent).toBe('Listo: ahora anota Pedro')
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      fireEvent.click(screen.getByTestId('bottom-sheet-fondo'))
      expect(c.cerrar).not.toHaveBeenCalled()
      vi.advanceTimersByTime(GRACIA_CIERRE_HECHO_MS)
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      expect(c.cerrar).toHaveBeenCalledTimes(1)
    } finally { vi.useRealTimers() }
  })

  it('la tarjeta ya la anota un jugador: la vista normal ofrece «Mandar link a Juan por WhatsApp» (se recupera al reabrir)', () => {
    render(<CambiarAnotadorSheet cambio={cambio()} userId={ORG} />)
    const link = screen.getByRole('link', { name: 'Mandar link a Juan por WhatsApp' })
    expect(link.style.overflowWrap).toBe('anywhere')
    expect(link.getAttribute('href')).toBe(linkDeWhatsappAlAnotador('Juan', 'Grupo 1', 'ABC'))
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.className).toContain('h-14')
    // La lista sigue ahí: se puede cambiar de anotador igual.
    expect(opciones()).toHaveLength(3)
  })

  it('sin link en la vista normal si anota el organizador, nadie, falta el código, la tarjeta se cerró, se está enviando, hay otra persona elegida o un aviso', () => {
    const casos: Partial<UseCambiarAnotadorReturn>[] = [
      { tarjeta: { ...tarjeta, anotador: { userId: ORG, nombre: null } } },
      { tarjeta: { ...tarjeta, adminMode: false, anotador: null } },
      { tarjeta: { ...tarjeta, codigo: null } },
      { tarjeta: { ...tarjeta, cerrada: true } },
      { elegido: ORG, envio: { estado: 'enviando' } },
      { elegido: 'u-pedro' },
      { envio: { estado: 'aviso', mensaje: 'Sin señal. Prueba de nuevo.' } },
    ]
    for (const p of casos) {
      render(<CambiarAnotadorSheet cambio={cambio(p)} userId={ORG} />)
      expect(screen.queryByRole('link', { name: /Mandar link/ })).toBeNull()
      cleanup()
    }
  })

  it('hecho sin código de tarjeta: solo Cerrar', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ envio: { estado: 'hecho', nombre: 'Pedro', whatsapp: null } })} userId={ORG} />)
    expect(screen.queryByRole('link', { name: 'Mandar link por WhatsApp' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy()
  })
})
