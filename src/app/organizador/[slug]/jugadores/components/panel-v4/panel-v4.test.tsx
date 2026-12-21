import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { FilaParaJugar } from '@/lib/data/tournaments/para-jugar'
import { FilaDelPanel } from './FilaDelPanel'
import { TarjetaDeInscripcion, type VarianteDeInscripcion } from './TarjetaDeInscripcion'
import { SeccionParaJugar } from './SeccionParaJugar'
import { SeccionSiLoNecesitas } from './SeccionSiLoNecesitas'
import { fraseDelInicio } from './PieDeInicio'
import { laFilaDelHcp, lasBases } from './PanelAntesDeIniciar'

vi.mock('next/link', () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }))

describe('FilaDelPanel', () => {
  it('un detalle largo queda en una línea con «…» y el texto completo en title', () => {
    const largo = 'Falta el tee de Juan Ignacio Fernández Concha'
    render(<FilaDelPanel testId="l" titulo="Tees y HCP" detalle={largo} estado="falta" accion={{ tipo: 'tocar', onTocar: () => {} }} />)
    const el = screen.getByTitle(largo)
    expect(el.style.whiteSpace).toBe('nowrap')
    expect(el.style.textOverflow).toBe('ellipsis')
  })

  it('una fila en falta se marca con «!», se destaca y dice el estado al lector de pantalla', () => {
    render(<FilaDelPanel testId="f" titulo="Tees y HCP" detalle="Falta el tee de 2" estado="falta" accion={{ tipo: 'tocar', onTocar: () => {} }} />)
    const fila = screen.getByTestId('f')
    expect(fila.dataset.estado).toBe('falta')
    expect(fila.textContent).toContain('!')
    expect(fila.textContent).toContain('Falta')
  })

  it('por confirmar muestra el número de pendientes', () => {
    render(<FilaDelPanel testId="f" titulo="Tees y HCP" detalle="9 tees sugeridos" estado="por_confirmar" pendientes={9} accion={{ tipo: 'tocar', onTocar: () => {} }} />)
    expect(screen.getByTestId('f').textContent).toMatch(/^.*9.*Tees y HCP/)
  })

  it('«ir» es un link; «tocar» un botón que avisa si está desplegado', () => {
    const onTocar = vi.fn()
    const { rerender } = render(<FilaDelPanel testId="f" titulo="Torneo" detalle="x" estado="listo" accion={{ tipo: 'ir', href: '/organizador/t/editar' }} />)
    expect(screen.getByTestId('f').getAttribute('href')).toBe('/organizador/t/editar')
    rerender(<FilaDelPanel testId="f" titulo="Bases" detalle="x" accion={{ tipo: 'tocar', onTocar, expandida: true, controla: 'c' }} />)
    fireEvent.click(screen.getByTestId('f'))
    expect(onTocar).toHaveBeenCalledOnce()
    expect(screen.getByTestId('f').getAttribute('aria-expanded')).toBe('true')
  })
})

const tarjeta = (variante: VarianteDeInscripcion, cupo: number | null = 16) => {
  const fns = { onAgregar: vi.fn(), onPegarLista: vi.fn(), onAbrir: vi.fn() }
  render(<TarjetaDeInscripcion variante={variante} aprobados={12} cupo={cupo} hrefInvitar="https://wa.me/?text=x" abriendo={false} {...fns} />)
  return fns
}

describe('TarjetaDeInscripcion', () => {
  it('abierta: título, «12 de 16», barra del cupo, Invitar por WhatsApp y Agregar', () => {
    const fns = tarjeta('abierta')
    const t = screen.getByTestId('tarjeta-inscripcion')
    expect(t.textContent).toContain('Inscripción abierta')
    expect(t.textContent).toContain('12 de 16')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('12')
    expect(screen.getByTestId('panel-invitar').getAttribute('href')).toBe('https://wa.me/?text=x')
    fireEvent.click(screen.getByRole('button', { name: /Agregar/ }))
    expect(fns.onAgregar).toHaveBeenCalledOnce()
  })

  it('cerrada: una sola línea, sin botones', () => {
    tarjeta('cerrada', 12)
    expect(screen.getByTestId('tarjeta-inscripcion').textContent).toContain('Inscripción cerrada')
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('del comité: Agregar y Pegar lista, sin Invitar', () => {
    const fns = tarjeta('comite', null)
    expect(screen.getByTestId('tarjeta-inscripcion').textContent).toContain('Lista del comité')
    expect(screen.getByTestId('tarjeta-inscripcion').textContent).toContain('12 inscritos')
    expect(screen.queryByTestId('panel-invitar')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Pegar lista' }))
    expect(fns.onPegarLista).toHaveBeenCalledOnce()
  })

  it('borrador: abrir inscripciones', () => {
    const fns = tarjeta('borrador')
    fireEvent.click(screen.getByRole('button', { name: 'Abrir inscripciones' }))
    expect(fns.onAbrir).toHaveBeenCalledOnce()
  })
})

const fila = (f: Partial<FilaParaJugar> & Pick<FilaParaJugar, 'clave' | 'estado'>): FilaParaJugar => ({
  titulo: f.clave, detalle: 'd', bloquea: f.estado === 'falta', sugerido: false, pendientes: null, equipos: null, donde: 'grupos', sinIndiceNombrados: [], ...f,
})

describe('SeccionParaJugar', () => {
  it('equipos con nombres largos: el nombre se corta con «…» y la cantidad siempre se ve', () => {
    render(
      <SeccionParaJugar errorDeLectura={null} accionDe={() => ({ tipo: 'tocar', onTocar: () => {} })} paraJugar={{
        filas: [fila({ clave: 'equipos', estado: 'listo', equipos: [{ nombre: 'Club de Golf Los Leones', lado: 'a', jugadores: 6 }, { nombre: 'Prince of Wales Country Club', lado: 'b', jugadores: 5 }] })],
        avance: { listas: 1, total: 1 }, sePuedeIniciar: true, teesEsperanElCierre: false,
      }} />,
    )
    const nombre = screen.getByTitle('Prince of Wales Country Club')
    expect(nombre.style.whiteSpace).toBe('nowrap')
    const cantidad = nombre.nextElementSibling as HTMLElement
    expect(cantidad.textContent?.trim()).toBe('5')
    expect(cantidad.style.flexShrink).toBe('0')
  })

  it('una fila en falta con un nombre largo queda en una línea (como la pinta el panel, no un string suelto)', () => {
    const largo = 'Falta el tee de Juan Ignacio Fernández Concha'
    render(
      <SeccionParaJugar errorDeLectura={null} accionDe={() => ({ tipo: 'tocar', onTocar: () => {} })} paraJugar={{
        filas: [fila({ clave: 'tees_y_hcp', estado: 'falta', detalle: largo, sugerido: true })],
        avance: { listas: 0, total: 1 }, sePuedeIniciar: true, teesEsperanElCierre: false,
      }} />,
    )
    const texto = screen.getByTitle(largo)
    expect(texto.style.whiteSpace).toBe('nowrap')
    expect(texto.style.textOverflow).toBe('ellipsis')
    expect((texto.parentElement as HTMLElement).style.flexWrap).toBe('nowrap')
  })

  it('cuenta las listas, pinta cada fila y la lleva adonde se arregla', () => {
    const accionDe = vi.fn(() => ({ tipo: 'tocar' as const, onTocar: () => {} }))
    render(
      <SeccionParaJugar
        errorDeLectura={null}
        accionDe={accionDe}
        paraJugar={{
          filas: [fila({ clave: 'torneo', estado: 'listo', donde: 'editar' }), fila({ clave: 'salidas', estado: 'falta' }), fila({ clave: 'tees_y_hcp', estado: 'todavia_no', sugerido: true })],
          avance: { listas: 1, total: 3 },
          sePuedeIniciar: false, teesEsperanElCierre: false,
        }}
      />,
    )
    const s = screen.getByTestId('panel-para-jugar')
    expect(s.textContent).toContain('Obligatorio')
    expect(s.textContent).toContain('1 de 3')
    expect(screen.getByTestId('fila-salidas').dataset.estado).toBe('falta')
    expect(within(screen.getByTestId('fila-tees_y_hcp')).getByText('sugerido')).toBeTruthy()
    expect(accionDe).toHaveBeenCalledWith('editar')
  })

  it('los equipos de una copa se muestran con su cuadrado y su cantidad', () => {
    render(
      <SeccionParaJugar errorDeLectura={null} accionDe={() => ({ tipo: 'tocar', onTocar: () => {} })} paraJugar={{
        filas: [fila({ clave: 'equipos', estado: 'listo', equipos: [{ nombre: 'Azul', lado: 'a', jugadores: 6 }, { nombre: 'Rojo', lado: 'b', jugadores: 6 }] })],
        avance: { listas: 1, total: 1 }, sePuedeIniciar: true, teesEsperanElCierre: false,
      }} />,
    )
    expect(screen.getByTestId('fila-equipos').textContent).toContain('Azul 6')
    expect(screen.getByTestId('fila-equipos').textContent).toContain('Rojo 6')
  })

  it('sin lista: «Revisando…»; con error de lectura: el aviso y Reintentar', () => {
    const onReintentar = vi.fn()
    const { rerender } = render(<SeccionParaJugar paraJugar={null} errorDeLectura={null} accionDe={() => ({ tipo: 'tocar', onTocar: () => {} })} />)
    expect(screen.getByText('Revisando…')).toBeTruthy()
    rerender(<SeccionParaJugar paraJugar={null} errorDeLectura={{ texto: 'No se pudieron leer los tees.', onReintentar }} accionDe={() => ({ tipo: 'tocar', onTocar: () => {} })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onReintentar).toHaveBeenCalledOnce()
  })
})

describe('SeccionSiLoNecesitas', () => {
  it('una fila con contenido lo despliega y lo pliega', () => {
    render(<SeccionSiLoNecesitas filas={[{ clave: 'bases', titulo: 'Bases del torneo', detalle: 'Cupo 16', contenido: <p>Cupo editable</p> }]} />)
    expect(screen.getByTestId('panel-si-lo-necesitas').textContent).toContain('Opcional')
    expect(screen.queryByText('Cupo editable')).toBeNull()
    fireEvent.click(screen.getByTestId('fila-bases'))
    expect(screen.getByText('Cupo editable')).toBeTruthy()
    fireEvent.click(screen.getByTestId('fila-bases'))
    expect(screen.queryByText('Cupo editable')).toBeNull()
  })

  it('aria-controls apunta a un contenedor que existe aunque esté plegado (hidden)', () => {
    render(<SeccionSiLoNecesitas filas={[{ clave: 'bases', titulo: 'Bases del torneo', detalle: 'Cupo 16', contenido: <p>Cupo editable</p> }]} />)
    const id = screen.getByTestId('fila-bases').getAttribute('aria-controls')
    const contenedor = document.getElementById(id ?? '')
    expect(contenedor).not.toBeNull()
    expect(contenedor?.hidden).toBe(true)
    fireEvent.click(screen.getByTestId('fila-bases'))
    expect(contenedor?.hidden).toBe(false)
  })

  it('una fila informativa no es link ni botón y no lleva flecha', () => {
    render(<SeccionSiLoNecesitas filas={[{ clave: 'hcp', titulo: 'Hándicap de juego', detalle: '85 % del HCP', ir: { tipo: 'info' } }]} />)
    const filaHcp = screen.getByTestId('fila-hcp')
    expect(filaHcp.tagName).toBe('DIV')
    expect(filaHcp.querySelector('svg')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('lasBases', () => {
  const hacer = { cupo: 'CUPO', aLosInscritos: vi.fn() }
  it('mientras se lee el evento espera: no navega, no despliega, no afirma un cupo', () => {
    expect(lasBases({ cargando: true, errorDeCarga: false, enEvento: false, cupo: 16 }, hacer)).toEqual({ detalle: 'Revisando…', ir: { tipo: 'info' } })
  })
  it('con la lectura del evento fallida no ofrece el cupo (podría ser de un evento)', () => {
    expect(lasBases({ cargando: false, errorDeCarga: true, enEvento: false, cupo: 16 }, hacer)).toEqual({ detalle: 'No se pudo revisar', ir: { tipo: 'info' } })
  })
  it('sin evento despliega el cupo', () => {
    expect(lasBases({ cargando: false, errorDeCarga: false, enEvento: false, cupo: 16 }, hacer)).toEqual({ detalle: 'Cupo 16', contenido: 'CUPO' })
    expect(lasBases({ cargando: false, errorDeCarga: false, enEvento: false, cupo: null }, hacer).detalle).toBe('Sin cupo')
  })
  it('en un evento lleva a los inscritos', () => {
    const b = lasBases({ cargando: false, errorDeCarga: false, enEvento: true, cupo: 16 }, hacer)
    expect(b.detalle).toBe('Lista del comité · sin cupo')
    expect(b.contenido).toBeUndefined()
    if (b.ir?.tipo === 'tocar') b.ir.onTocar()
    expect(hacer.aLosInscritos).toHaveBeenCalledOnce()
  })
})

describe('fraseDelInicio', () => {
  it('dice el día corto; sin fecha, solo «en la cancha»', () => {
    expect(fraseDelInicio('2026-12-12')).toBe('El torneo se inicia el sáb 12 dic, en la cancha')
    expect(fraseDelInicio(null)).toBe('El torneo se inicia en la cancha')
  })
})

describe('laFilaDelHcp — «Hándicap de juego» como el mockup v4-04 (PR 2b)', () => {
  const t = { slug: 'ryder', modo_juego: 'neto', hcp_pct: 100, format: 'match_play', formato_juego: 'match_play' }
  const pinta = (fila: NonNullable<ReturnType<typeof laFilaDelHcp>>) =>
    render(<SeccionSiLoNecesitas filas={[fila]} />)

  it('neto al 100: «100 % del HCP» con «sugerido» y flecha a Editar, directo al control', () => {
    pinta(laFilaDelHcp(t)!)
    const link = screen.getByTestId('fila-hcp')
    expect(link.getAttribute('href')).toBe('/organizador/ryder/editar#editar-hcp-pct')
    expect(within(link).getByText('100 % del HCP')).toBeTruthy()
    expect(within(link).getByText('sugerido')).toBeTruthy()
    expect(link.querySelector('svg')).not.toBeNull()
  })

  it('al 85 (lo eligió el organizador): sin «sugerido», con flecha', () => {
    pinta(laFilaDelHcp({ ...t, format: 'stroke_play', formato_juego: 'stroke_play', hcp_pct: 85 })!)
    const link = screen.getByTestId('fila-hcp')
    expect(within(link).getByText('85 % del HCP')).toBeTruthy()
    expect(within(link).queryByText('sugerido')).toBeNull()
  })

  it('el % que JUEGA (hcpPctDelTorneo): un valor fuera de las opciones se muestra 100 y sugerido', () => {
    pinta(laFilaDelHcp({ ...t, hcp_pct: 60 })!)
    expect(screen.getByText('100 % del HCP')).toBeTruthy()
    expect(screen.getByText('sugerido')).toBeTruthy()
  })

  it('gross o bola compartida: no hay fila (no se elige el %)', () => {
    expect(laFilaDelHcp({ ...t, modo_juego: 'gross', hcp_pct: 85 })).toBeNull()
    expect(laFilaDelHcp({ ...t, format: 'scramble', formato_juego: 'scramble' })).toBeNull()
    expect(laFilaDelHcp({ ...t, format: 'foursome', formato_juego: null })).toBeNull()
  })

  it('best ball neto sí (cada jugador juega su bola con su %)', () => {
    expect(laFilaDelHcp({ ...t, format: 'best_ball', formato_juego: 'best_ball', hcp_pct: 85 })?.detalle).toBe('85 % del HCP')
  })
})

