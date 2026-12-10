import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { CopaEnVivo, HoyoDelMatchEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import { hoyosDelMatchEnVivo } from '@/lib/data/tournaments/copa'
import { calcularMatchPlay } from '@/golf/formats/match-play'
import { LEONES_1_9 } from '@/golf/formats/__fixtures__/los-leones-1-9'
import CopaRyder, { ALTO_DEL_MARCADOR_DE_LA_COPA_PX, COPY_MATCHES_AL_INICIAR, ALTO_TIRA_DE_LA_COPA_PX, MarcadorDeLaCopa } from './CopaRyder'

const hoyo = (numero: number, extra: Partial<HoyoDelMatchEnVivo> = {}): HoyoDelMatchEnVivo => ({
  numero, par: 4, golpesA: 4, golpesB: 4, recibeA: 0, recibeB: 0, resultado: 'halved', estado: 0, trasElCierre: false, ...extra,
})
const SIN_JUGAR = { resultado: 'not_played' as const, golpesA: null, golpesB: null }

// Lienzo 10b: Pérez (Junior) 1 UP con 3 por jugar. La tarjeta viene al revés (Ross primero): se orienta.
// Hoyo 5: Ross le da el hoyo a Pérez (concesión). Ross recibe golpe en el 4 y en el 7.
const perezRoss: MatchEnVivo = {
  id: 'g3', grupo: 'Match 3', a: { nombre: 'Cristián Ross', lado: 'B' }, b: { nombre: 'Agustín Pérez', lado: 'A' },
  estado: 'en_juego', marcador: '1 UP', lider: 'b', jugados: 6, valor: 1,
  hoyos: [
    hoyo(1), hoyo(2),
    hoyo(3, { golpesA: 4, golpesB: 3, resultado: 'won_b', estado: -1 }),
    hoyo(4, { golpesA: 6, golpesB: 5, recibeA: 1, resultado: 'halved', estado: -1 }),
    hoyo(5, { golpesA: null, golpesB: null, resultado: 'conceded_a', estado: -2 }),
    hoyo(6, { golpesA: 3, golpesB: 4, resultado: 'won_a', estado: -1 }),
    hoyo(7, { ...SIN_JUGAR, recibeA: 1, estado: -1 }), hoyo(8, { ...SIN_JUGAR, estado: -1 }), hoyo(9, { ...SIN_JUGAR, estado: -1 }),
  ],
}
const ruizCorrea: MatchEnVivo = {
  id: 'g1', grupo: 'Match 1', a: { nombre: 'Tomás Lamarca', lado: 'A' }, b: { nombre: 'Juan José Lamarca', lado: 'B' },
  estado: 'por_cerrar', marcador: '2&1', lider: 'a', jugados: 8, valor: 1,
  hoyos: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => hoyo(n, { resultado: n <= 2 ? 'won_a' : 'halved', estado: 2 })).concat(hoyo(9, { ...SIN_JUGAR, estado: 2, trasElCierre: true })),
}
const copa: CopaEnVivo = {
  lados: { A: { id: 'j', nombre: 'Junior' }, B: { id: 's', nombre: 'Senior' } },
  marcador: {
    oficial: { A: 1.5, B: 0.5 }, proyectado: { A: 3, B: 1 }, cerrados: 2, porCerrar: 1, enJuego: 1, sinEmpezar: 2, sinTerminar: 0,
    puntosEnJuego: 6, puntosParaGanar: 3.5, decidida: null, virtual: null,
  },
  sinMarcador: [],
  matches: [ruizCorrea, perezRoss],
}

/** El texto que se ve (sin la copia invisible con la que se mide si el nombre cabe). */
const textoDe = (el: HTMLElement) => {
  const copia = el.cloneNode(true) as HTMLElement
  copia.querySelectorAll('[data-testid="medida-del-nombre"]').forEach((n) => n.remove())
  return copia.textContent?.replace(/\s+/g, ' ').trim()
}

describe('CopaRyder (lienzo 10 · 10b · 10c)', () => {
  it('lista: marcador por equipo, «primero a 3½», Junior a la izquierda y lo que queda al centro', () => {
    render(<CopaRyder copa={copa} />)
    expect(screen.getByLabelText('Junior: 1½ puntos')).toBeTruthy()
    expect(screen.getByLabelText('Senior: ½ puntos')).toBeTruthy()
    expect(screen.getByText('Gana el primero en llegar a 3½')).toBeTruthy()
    const filas = screen.getAllByRole('button', { expanded: false })
    // Al centro, con nombre, quién va arriba (o ganó): el nombre corto del match (padre e hijo: el de pila).
    expect(textoDe(filas[0])).toBe('Tomás LamarcaTomásGanó 2&1Falta cerrar la tarjetaJuan José Lamarca')
    // Sin «quedan N» (inbox 10-dic): solo el estado.
    expect(textoDe(filas[1])).toBe('Agustín PérezPérez1 UPCristián Ross')
    expect(filas[1].getAttribute('aria-label')).toBe('Agustín Pérez contra Cristián Ross. Agustín Pérez 1 UP')
  })

  it('tocar un match lo abre en su lugar con el titular y la tira de 9 hoyos', () => {
    render(<CopaRyder copa={copa} />)
    fireEvent.click(screen.getByRole('button', { name: /^Agustín Pérez contra/ }))
    expect(screen.getByText('1 UP Pérez')).toBeTruthy()
    expect(screen.getByText('6 de 9 hoyos')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Hoyo 3 · Par 4 · Agustín gana' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Hoyo 4 · Par 4 · Empate · con golpe para Senior' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Hoyo 5 · Par 4 · Agustín gana' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Hoyo 7 · Par 4 · Por jugar · con golpe para Senior' })).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('«Ver hoyo a hoyo» despliega la tabla; en el hoyo dado el ganador lleva su círculo y el otro «—»', () => {
    render(<CopaRyder copa={copa} />)
    fireEvent.click(screen.getByRole('button', { name: /^Agustín Pérez contra/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver hoyo a hoyo' }))
    const tabla = screen.getByRole('table')
    const encabezados = within(tabla).getAllByRole('columnheader').map(textoDe)
    expect(encabezados).toEqual(['HOYO', 'Pérez', 'MATCH', 'Ross'])
    const fila5 = within(tabla).getAllByRole('row')[5]
    expect(within(fila5).getByRole('img', { name: 'Pérez: le dieron el hoyo' })).toBeTruthy()
    const dio = within(fila5).getByRole('img', { name: 'Ross: dio el hoyo' })
    expect(textoDe(dio)).toBe('—')
    expect(textoDe(fila5)).toContain('2UP')
    expect(within(tabla).getByRole('img', { name: 'Ross: 6, recibe 1 golpe' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ocultar hoyo a hoyo' })).toBeTruthy()
  })

  it('sin marcador por un jugador sin lado: el organizador ve qué corregir; el espectador, solo los matches', () => {
    const rota: CopaEnVivo = { ...copa, marcador: null, sinMarcador: [{ motivo: 'jugador_sin_lado', grupo: 'Match 3', jugador: 'Cristián Ross' }] }
    const { unmount } = render(<CopaRyder copa={rota} audiencia="organizer" />)
    expect(screen.getByText('Falta asignar Junior o Senior a Cristián Ross (Match 3).')).toBeTruthy()
    expect(screen.getByText('La copa no suma puntos todavía')).toBeTruthy()
    unmount()
    // Torneo cerrado: ya no va a sumar sola; el título no promete «todavía».
    const cerrada = render(<CopaRyder copa={rota} audiencia="organizer" cerrada />)
    expect(screen.getByText('La copa no tiene marcador')).toBeTruthy()
    expect(screen.queryByText('La copa no suma puntos todavía')).toBeNull()
    cerrada.unmount()
    render(<CopaRyder copa={rota} />)
    expect(screen.queryByText(/Falta asignar/)).toBeNull()
    expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(2)
  })

  it('los botones muestran el foco del teclado (sin all: unset, con anillo en :focus-visible)', () => {
    render(<CopaRyder copa={copa} />)
    fireEvent.click(screen.getByRole('button', { name: /^Agustín Pérez contra/ }))
    for (const b of screen.getAllByRole('button')) {
      expect(b.getAttribute('style') ?? '').not.toMatch(/(^|;\s*)all\s*:/)
      expect(b.className).toContain('focus-visible:outline-2')
    }
  })
})

describe('CopaRyder: valor por match (decisión 01-dic)', () => {
  it('con todo a 1: sin «vale», sin «puntos en juego» y la proyección de siempre (fuera del en vivo)', () => {
    const { container } = render(<CopaRyder copa={copa} />)
    expect(container.textContent).not.toMatch(/vale|Copa a|puntos en juego|Capitanes/)
    expect(screen.getByLabelText('Cierre proyectado: Junior 3, Senior 1')).toBeTruthy()
  })

  it('en el en vivo, con todo a 1: sin «Cierre proyectado» (Juanjo 10-dic: lo dice el GWI)', () => {
    const { container } = render(<CopaRyder copa={copa} enVivo />)
    expect(container.textContent).not.toMatch(/vale|Copa a|puntos en juego|Capitanes|Cierre proyectado/)
  })

  it('un match a 2 con el capitán de un solo equipo: la C solo junto a ESE jugador y «×2» sobre el estado (inbox 10-dic)', () => {
    const conValor: CopaEnVivo = {
      ...copa,
      marcador: { ...copa.marcador!, puntosEnJuego: 7, puntosParaGanar: 4 },
      // Ross (Senior) es el capitán de su equipo; Pérez no lo es: una sola C en la fila.
      matches: [ruizCorrea, { ...perezRoss, valor: 2, a: { ...perezRoss.a, capitan: true } }],
    }
    render(<CopaRyder copa={conValor} />)
    expect(screen.getByText('7 puntos en juego · gana con 4')).toBeTruthy()
    expect(screen.queryByText(/Gana el primero/)).toBeNull()
    const fila = screen.getByRole('button', { name: /^vale 2\. Agustín Pérez contra Cristián Ross, capitán\./ })
    expect(textoDe(fila)).toBe('Agustín Pérez×2Pérez1 UPCristián Ross C')
    const visibles = within(within(fila).getAllByTestId('nombre-de-la-fila')[1]).getAllByTestId('marca-de-capitan')
    expect(visibles).toHaveLength(1)
    expect(within(within(fila).getAllByTestId('nombre-de-la-fila')[0]).queryByTestId('marca-de-capitan')).toBeNull()
    // La C pegada a la última palabra del nombre: nunca queda sola en una línea.
    expect(visibles[0].parentElement?.style.whiteSpace).toBe('nowrap')
    expect(visibles[0].parentElement?.textContent).toBe('Ross C')
    expect(within(fila).getByTestId('fila-multiplicador').textContent).toBe('×2')
    // Un match que vale 1 y sin capitanes: ni marca ni multiplicador, pero sí la flecha de que se despliega.
    const otra = screen.getAllByRole('button', { expanded: false }).find(b => b !== fila && /contra/.test(b.getAttribute('aria-label') ?? ''))!
    expect(within(otra).queryByTestId('marca-de-capitan')).toBeNull()
    expect(within(otra).queryByTestId('fila-multiplicador')).toBeNull()
    expect(within(otra).getByTestId('fila-flecha')).toBeTruthy()
  })

  it('decidida: sin «Cierre proyectado»; con valores, «7 puntos en juego · gana con 4» bajo el titular', () => {
    const decidida: CopaEnVivo = {
      ...copa,
      marcador: { ...copa.marcador!, oficial: { A: 4, B: 1 }, puntosEnJuego: 7, puntosParaGanar: 4, decidida: 'A' },
      matches: [ruizCorrea, { ...perezRoss, valor: 2 }],
    }
    render(<CopaRyder copa={decidida} />)
    expect(screen.getByText('Junior gana la copa')).toBeTruthy()
    expect(screen.getByText('7 puntos en juego · gana con 4')).toBeTruthy()
    expect(screen.queryByLabelText(/Cierre proyectado/)).toBeNull()
  })
})

describe('CopaRyder: llegar con el match abierto (LB-I, ?match=)', () => {
  /** Corre los requestAnimationFrame pendientes (scroll y foco van tras pintar). */
  const pintarFrames = async () => { await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))) }) }

  it('abre el match pedido, lo lleva a la vista y le da el foco; los demás quedan cerrados', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<CopaRyder copa={copa} matchInicial="g3" />)
    const fila = screen.getByRole('button', { name: /^Agustín Pérez contra/ })
    expect(fila.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('1 UP Pérez')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ver hoyo a hoyo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Tomás Lamarca contra/ }).getAttribute('aria-expanded')).toBe('false')
    await pintarFrames()
    expect(document.activeElement).toBe(fila)
    expect(scroll).toHaveBeenCalledTimes(1)
    scroll.mockRestore()
  })

  it('con «Anotar …» arriba (llevarAlMatch=false) el match se abre pero la página no se desplaza: la acción principal queda a la vista', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<CopaRyder copa={copa} matchInicial="g3" llevarAlMatch={false} />)
    expect(screen.getByRole('button', { name: /^Agustín Pérez contra/ }).getAttribute('aria-expanded')).toBe('true')
    await pintarFrames()
    expect(scroll).not.toHaveBeenCalled()
    scroll.mockRestore()
  })

  it('una sola vez: cerrarlo a mano no lo vuelve a abrir con la siguiente respuesta del polling', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { rerender } = render(<CopaRyder copa={copa} matchInicial="g3" />)
    await pintarFrames()
    const fila = screen.getByRole('button', { name: /^Agustín Pérez contra/ })
    fireEvent.click(fila)
    expect(fila.getAttribute('aria-expanded')).toBe('false')
    rerender(<CopaRyder copa={{ ...copa, matches: [...copa.matches] }} matchInicial="g3" />)
    await pintarFrames()
    expect(screen.getByRole('button', { name: /^Agustín Pérez contra/ }).getAttribute('aria-expanded')).toBe('false')
    expect(scroll).toHaveBeenCalledTimes(1)
    scroll.mockRestore()
  })

  it('el match llega después (polling): se abre cuando aparece', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { rerender } = render(<CopaRyder copa={{ ...copa, matches: [ruizCorrea] }} matchInicial="g3" />)
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0)
    rerender(<CopaRyder copa={copa} matchInicial="g3" />)
    await pintarFrames()
    expect(screen.getByRole('button', { name: /^Agustín Pérez contra/ }).getAttribute('aria-expanded')).toBe('true')
    scroll.mockRestore()
  })

  it('un match que no está en la copa se ignora: todo cerrado, sin scroll ni error', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<CopaRyder copa={copa} matchInicial="no-existe" />)
    await pintarFrames()
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0)
    expect(scroll).not.toHaveBeenCalled()
    scroll.mockRestore()
  })

  it('«Ver la tarjeta» (Fable P1-1): solo en el match pedido y con el código de quien anotó, 44 px, a la ronda', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<CopaRyder copa={copa} matchInicial="g3" tarjetaDelMatch="B4F5Y2" />)
    await pintarFrames()
    const link = screen.getByRole('link', { name: 'Ver la tarjeta' })
    expect(link.getAttribute('href')).toBe('/ronda-libre/B4F5Y2')
    expect(link.style.minHeight).toBe('44px')
    scroll.mockRestore()
  })

  it('sin código (cualquier visor que abre un match a mano): sin «Ver la tarjeta»', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<CopaRyder copa={copa} matchInicial="g3" />)
    await pintarFrames()
    expect(screen.queryByRole('link', { name: 'Ver la tarjeta' })).toBeNull()
    scroll.mockRestore()
  })
})

describe('MarcadorDeLaCopa: alto reservable (la portada lo guarda mientras carga, Fable 2ª vuelta P2-A)', () => {
  it('tiras + leyenda de dos líneas de alto fijo suman la constante que reserva la portada', () => {
    render(<MarcadorDeLaCopa copa={copa} />)
    const leyenda = screen.getByTestId('leyenda-del-marcador')
    const minLeyenda = parseInt(leyenda.style.minHeight, 10)
    const gap = parseInt((leyenda.parentElement as HTMLElement).style.gap, 10)
    const rotulo = screen.getByTestId('rotulo-puntos-ganados')
    expect(parseInt(rotulo.style.lineHeight, 10) + gap + ALTO_TIRA_DE_LA_COPA_PX + gap + minLeyenda).toBe(ALTO_DEL_MARCADOR_DE_LA_COPA_PX)
    // En juego: titular + «Cierre proyectado», cada una con su alto de línea fijo.
    const lineas = Array.from(leyenda.children) as HTMLElement[]
    expect(lineas).toHaveLength(2)
    for (const l of lineas) expect(l.style.lineHeight).toBe('20px')
  })

  it('en el en vivo con todo a 1: reserva solo la línea del titular (sin hueco bajo el titular, como el mockup)', () => {
    render(<MarcadorDeLaCopa copa={copa} enVivo />)
    const leyenda = screen.getByTestId('leyenda-del-marcador')
    expect(leyenda.style.minHeight).toBe('20px')
    expect(leyenda.children).toHaveLength(1)
  })

  it('en el en vivo con puntaje personalizado: reserva las dos líneas (titular + puntos en juego)', () => {
    const conValor: CopaEnVivo = { ...copa, matches: [ruizCorrea, { ...perezRoss, valor: 2 }], marcador: { ...copa.marcador!, puntosEnJuego: 7, puntosParaGanar: 4 } }
    render(<MarcadorDeLaCopa copa={conValor} enVivo />)
    const leyenda = screen.getByTestId('leyenda-del-marcador')
    expect(leyenda.style.minHeight).toBe('46px')
    expect(Array.from(leyenda.children).map((l) => l.textContent)).toEqual(['Junior lidera 1½ a ½', '7 puntos en juego · gana con 4'])
  })
})

describe('MarcadorDeLaCopa: la leyenda nunca pasa de dos líneas (Fable 3ª vuelta P2-2)', () => {
  const conValor = [ruizCorrea, { ...perezRoss, valor: 2, capitanes: true }]
  const m = copa.marcador!
  const estados: Array<[string, CopaEnVivo]> = [
    ['en juego', copa],
    ['en juego con valores', { ...copa, matches: conValor, marcador: { ...m, puntosEnJuego: 7, puntosParaGanar: 4 } }],
    ['decidida con valores', { ...copa, matches: conValor, marcador: { ...m, puntosEnJuego: 7, puntosParaGanar: 4, decidida: 'A' } }],
    ['virtual', { ...copa, marcador: { ...m, enJuego: 0, sinEmpezar: 0, porCerrar: 2, virtual: 'A' } }],
    ['virtual con valores', { ...copa, matches: conValor, marcador: { ...m, enJuego: 0, sinEmpezar: 0, porCerrar: 2, puntosEnJuego: 7, puntosParaGanar: 4, virtual: 'A' } }],
    ['virtual empatada con valores', { ...copa, matches: conValor, marcador: { ...m, enJuego: 0, sinEmpezar: 0, porCerrar: 2, puntosEnJuego: 7, puntosParaGanar: 4, virtual: 'empate' } }],
    ['matches por resolver con valores y tarjetas por cerrar', { ...copa, matches: conValor, marcador: { ...m, enJuego: 0, sinEmpezar: 0, sinTerminar: 1, porCerrar: 1, puntosEnJuego: 7, puntosParaGanar: 4 } }],
  ]

  it.each(estados)('%s: como mucho dos líneas', (_nombre, c) => {
    render(<MarcadorDeLaCopa copa={c} />)
    const lineas = screen.getAllByTestId('leyenda-del-marcador').at(-1)!.children
    expect(lineas.length).toBeGreaterThan(0)
    expect(lineas.length).toBeLessThanOrEqual(2)
  })

  it('copa virtual: el titular dice quién gana y no se pinta «Cierre proyectado»', () => {
    render(<MarcadorDeLaCopa copa={estados[3][1]} />)
    expect(screen.getByText('Junior gana · falta cerrar tarjetas')).toBeTruthy()
    expect(screen.queryByLabelText(/Cierre proyectado/)).toBeNull()
  })

  it('en el en vivo con puntaje personalizado: titular del mockup y debajo «7 puntos en juego · gana con 4»', () => {
    render(<MarcadorDeLaCopa copa={estados[1][1]} enVivo />)
    const lineas = Array.from(screen.getByTestId('leyenda-del-marcador').children).map((l) => l.textContent)
    expect(lineas).toEqual(['Junior lidera 1½ a ½', '7 puntos en juego · gana con 4'])
  })

  it('fuera del en vivo con ×N y 1½ a ½: como en prod, lo que vale la copa y «Cierre proyectado» debajo', () => {
    render(<MarcadorDeLaCopa copa={estados[1][1]} />)
    const leyenda = screen.getByTestId('leyenda-del-marcador')
    expect(leyenda.children[0].textContent).toBe('7 puntos en juego · gana con 4')
    expect(screen.getByTestId('proyeccion-de-la-copa')).toBeTruthy()
    expect(leyenda.textContent).not.toMatch(/lidera/)
  })

  it('en el en vivo con ×N a 0 a 0: el titular ya es la línea de puntos y no se reserva una segunda', () => {
    const cero: CopaEnVivo = { ...estados[1][1], marcador: { ...m, oficial: { A: 0, B: 0 }, puntosEnJuego: 7, puntosParaGanar: 4 } }
    render(<MarcadorDeLaCopa copa={cero} enVivo />)
    const leyenda = screen.getByTestId('leyenda-del-marcador')
    expect(Array.from(leyenda.children).map((l) => l.textContent)).toEqual(['7 puntos en juego · gana con 4'])
    expect(leyenda.style.minHeight).toBe('20px')
  })
})


describe('MarcadorDeLaCopa: dos marcadores que no se confunden (simulación 09-dic)', () => {
  it('las tiras van rotuladas «Puntos ganados» y la proyección dice «Cierre proyectado:» a 13 px, en color de texto', () => {
    render(<MarcadorDeLaCopa copa={copa} />)
    const grupo = screen.getByRole('group', { name: 'Marcador de la copa' })
    expect(within(grupo).getByText('Puntos ganados')).toBeTruthy()
    const proyeccion = screen.getByTestId('proyeccion-de-la-copa')
    expect(proyeccion.style.fontSize).toBe('13px')
    const rotulo = within(proyeccion).getByText('Cierre proyectado:')
    expect(rotulo.style.fontSize).toBe('')
    expect(rotulo.style.textTransform).toBe('')
    expect(rotulo.style.color).toBe('var(--text-2)')
  })

  it('la proyección va en una sola línea: si no cabe se cortan los nombres, nunca los puntos', () => {
    render(<MarcadorDeLaCopa copa={copa} />)
    const proyeccion = screen.getByTestId('proyeccion-de-la-copa')
    expect(proyeccion.style.whiteSpace).toBe('nowrap')
    for (const lado of ['A', 'B']) {
      const puntos = screen.getByTestId(`proyeccion-puntos-${lado}`)
      expect(puntos.style.flexShrink).toBe('0')
      for (let el: HTMLElement | null = puntos; el && el !== proyeccion; el = el.parentElement) expect(el.style.textOverflow).not.toBe('ellipsis')
      expect((puntos.previousElementSibling as HTMLElement).style.textOverflow).toBe('ellipsis')
    }
  })

  it('el lector de pantalla oye el marcador: cada tira y la proyección son elementos con nombre', () => {
    render(<MarcadorDeLaCopa copa={copa} />)
    const grupo = screen.getByRole('group', { name: 'Marcador de la copa' })
    const nombres = within(grupo).getAllByRole('img').map((el) => el.getAttribute('aria-label'))
    expect(nombres).toEqual(['Junior: 1½ puntos', 'Senior: ½ puntos', 'Cierre proyectado: Junior 3, Senior 1'])
  })

  it('en el en vivo no hay segundo marcador: sin «Cierre proyectado»', () => {
    render(<MarcadorDeLaCopa copa={copa} enVivo />)
    const grupo = screen.getByRole('group', { name: 'Marcador de la copa' })
    expect(screen.queryByTestId('proyeccion-de-la-copa')).toBeNull()
    expect(grupo.textContent).not.toMatch(/Cierre proyectado/)
  })
})

describe('CopaRyder con los golpes del motor: 9 hoyos, CH reales de 9 hoyos, SI real de Los Leones 1–9 (inbox 10-dic)', () => {
  /**
   * Match de 9 hoyos armado por el MISMO camino que el en vivo (motor → `hoyosDelMatchEnVivo`), sin escribir a mano
   * `recibeA/B`. Todos los hoyos empatados en neto (Ross hace 4 + sus golpes): el match llega vivo al 9 y la tabla
   * muestra cada hoyo.
   */
  function matchDelMotor(chPerez: number, chRoss: number): MatchEnVivo {
    const opciones = { courseHandicapA: chPerez, courseHandicapB: chRoss, totalHoles: 9 as const, modo: 'neto' as const }
    const golpes = calcularMatchPlay({}, {}, LEONES_1_9, opciones).holes
    const perez = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, 4]))
    const ross = Object.fromEntries(golpes.map((h) => [h.numero, 4 + h.strokesB]))
    const r = calcularMatchPlay(perez, ross, LEONES_1_9, opciones)
    return {
      id: 'g9', grupo: 'Match 3', a: { nombre: 'Agustín Pérez', lado: 'A' }, b: { nombre: 'Cristián Ross', lado: 'B' },
      estado: 'por_cerrar', marcador: 'AS', lider: null, jugados: r.holesPlayed, valor: 1, hoyos: hoyosDelMatchEnVivo(r.holes),
    }
  }
  const pelotasEnLaTira = (numero: number) =>
    screen.getByRole('img', { name: new RegExp(`^Hoyo ${numero} ·`) }).lastElementChild?.childElementCount ?? -1

  function abrir(m: MatchEnVivo) {
    render(<CopaRyder copa={{ ...copa, matches: [m] }} />)
    fireEvent.click(screen.getByRole('button', { name: /^Agustín Pérez contra/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver hoyo a hoyo' }))
    return screen.getByRole('table')
  }

  it('CH 5 vs 15 (diferencia 10): Ross recibe 2 en el 4 (SI 1 del nueve) y 1 en el resto, en la tira y en la tabla', () => {
    const tabla = abrir(matchDelMotor(5, 15))
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(pelotasEnLaTira)).toEqual([1, 1, 1, 2, 1, 1, 1, 1, 1])
    expect(within(tabla).getAllByRole('img', { name: /^Ross: \d+, recibe 2 golpes$/ }).map((e) => e.getAttribute('aria-label'))).toEqual(['Ross: 6, recibe 2 golpes'])
    expect(within(tabla).getAllByRole('img', { name: /^Ross: 5, recibe 1 golpe$/ })).toHaveLength(8)
    expect(within(tabla).queryAllByRole('img', { name: /^Pérez: .*recibe/ })).toHaveLength(0)
  })

  it('CH 3 vs 15 (diferencia 12): 2 pelotas en el 4, el 7 y el 9 (SI 1, 2 y 3 del nueve)', () => {
    const tabla = abrir(matchDelMotor(3, 15))
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(pelotasEnLaTira)).toEqual([1, 1, 1, 2, 1, 1, 2, 1, 2])
    expect(within(tabla).getAllByRole('img', { name: /recibe 2 golpes$/ })).toHaveLength(3)
  })

  it('CH 9 vs 15 (diferencia 6, la de siempre): una pelota por hoyo con golpe, nunca 2', () => {
    abrir(matchDelMotor(9, 15))
    const pelotas = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(pelotasEnLaTira)
    expect(pelotas.reduce((a, b) => a + b, 0)).toBe(6)
    expect(Math.max(...pelotas)).toBe(1)
  })
})

describe('CopaRyder por iniciar', () => {
  it('con marcador y sin matches (copa sin iniciar) no dice que no hay matches armados', () => {
    render(<CopaRyder copa={{ ...copa, matches: [] }} />)
    expect(screen.getByTestId('copa-sin-matches').textContent).toBe(COPY_MATCHES_AL_INICIAR)
    // Y sobre la frase, el marcador de la copa (el 0 a 0 y lo que hay en juego).
    expect(screen.getByRole('group', { name: /marcador/i })).toBeTruthy()
  })
  it('sin marcador (sin grupos): «Aún no hay matches armados.»', () => {
    render(<CopaRyder copa={{ ...copa, matches: [], marcador: null }} />)
    expect(screen.getByTestId('copa-sin-matches').textContent).toBe('Aún no hay matches armados.')
  })
})
