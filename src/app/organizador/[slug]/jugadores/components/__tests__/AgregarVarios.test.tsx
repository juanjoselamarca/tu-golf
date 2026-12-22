// @vitest-environment jsdom
// LB-18: «Varios» agrega con UN toque. La lista que se ve debajo es la revisión; antes había que tocar
// «Confirmar y agregar» y después «Agregar N invitados».
import { useEffect, useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

import { AgregarVarios } from '../AgregarVarios'
import { useLoteDelAlta } from '../../hooks/useLoteDelAlta'
import { leerListaPegada, escribirLinea, type LineaDeLaLista, type ResultadoDeInscribir } from '../../hooks/listaPegada'
import { EnLaPestana, ProveedorDelPanel, ProveedorDeTeesDelAlta, useContextoDelPanel } from '../../hooks/contextoDelPanel'
import type { TorneoParaTraer } from '@/lib/data/tournaments/traer-inscritos'
import type { Category, Tournament } from '../../types'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'

type Inscribir = (e: LineaDeLaLista[]) => Promise<ResultadoDeInscribir>
const ninguno: Inscribir = async () => ({ agregados: 0, fallidas: [] })

function Montar({ onInscribirBatch }: { onInscribirBatch: Inscribir }) {
  const lote = useLoteDelAlta()
  return <AgregarVarios lote={lote} onInscribirBatch={onInscribirBatch} hcpCalcMode="whs" />
}

/** El panel guarda el lote; la hoja (y con ella el formulario) se monta y desmonta, como al cerrarla y reabrirla. */
function PanelConHoja({ onInscribirBatch }: { onInscribirBatch: Inscribir }) {
  const lote = useLoteDelAlta()
  const [abierta, setAbierta] = useState(true)
  return (
    <>
      <button type="button" onClick={() => setAbierta(a => !a)}>hoja</button>
      {abierta && <AgregarVarios lote={lote} onInscribirBatch={onInscribirBatch} hcpCalcMode="whs" />}
    </>
  )
}

function PanelLeyendoTees({ leyendo, onInscribirBatch }: { leyendo: boolean; onInscribirBatch: Inscribir }) {
  const publicar = useContextoDelPanel()?.setLeyendoTees
  useEffect(() => { publicar?.(leyendo) }, [publicar, leyendo])
  return <Montar onInscribirBatch={onInscribirBatch} />
}

describe('AgregarVarios', () => {
  it('mientras se leen los tees no se agrega: nadie queda sin tee por tocar antes', () => {
    const torneo = { id: 't', format: 'stroke_play' } as unknown as Tournament
    const pantalla = (leyendo: boolean) => <ProveedorDelPanel tournament={torneo}><PanelLeyendoTees leyendo={leyendo} onInscribirBatch={ninguno} /></ProveedorDelPanel>
    const { rerender } = render(pantalla(true))
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan Pérez' } })
    expect((screen.getByRole('button', { name: 'Agregar 1 jugador' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Leyendo los tees de la cancha…')).toBeTruthy()
    rerender(pantalla(false))
    expect((screen.getByRole('button', { name: 'Agregar 1 jugador' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // e2e «Agregar 24» (detalles-v4): el aviso de lectura lo publica un efecto de `useTees`, que corre después de que la
  // lista ya se ve. Sin partir leyendo, entre medio se podía agregar sin el tee por elegir.
  it('con cancha, se parte leyendo los tees aunque nadie lo haya publicado todavía; sin cancha, no hay nada que leer', () => {
    const conCancha = { id: 't', format: 'stroke_play', course_id: 'c1' } as unknown as Tournament
    const { unmount } = render(<ProveedorDelPanel tournament={conCancha}><Montar onInscribirBatch={ninguno} /></ProveedorDelPanel>)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan Pérez' } })
    expect((screen.getByRole('button', { name: 'Agregar 1 jugador' }) as HTMLButtonElement).disabled).toBe(true)
    unmount()
    const sinCancha = { id: 't', format: 'stroke_play', course_id: null } as unknown as Tournament
    render(<ProveedorDelPanel tournament={sinCancha}><Montar onInscribirBatch={ninguno} /></ProveedorDelPanel>)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan Pérez' } })
    expect((screen.getByRole('button', { name: 'Agregar 1 jugador' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('un solo toque inscribe toda la lista y la limpia', async () => {
    const onInscribirBatch = vi.fn(async (e: LineaDeLaLista[]) => ({ agregados: e.length, fallidas: [] }))
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan Pérez, 18.4\nAna Soto' } })

    const lista = screen.getByRole('list', { name: 'Se agregan' })
    expect(lista.textContent).toContain('Juan Pérez')
    expect(lista.textContent).toContain('sin índice')

    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2 agregados'))
    expect(onInscribirBatch).toHaveBeenCalledTimes(1)
    expect(onInscribirBatch).toHaveBeenCalledWith([{ name: 'Juan Pérez', hcp: 18.4 }, { name: 'Ana Soto', hcp: null }])
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('')
    // No queda ningún segundo paso de confirmación.
    expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull()
  })

  it('si no entra ninguno, la lista queda escrita para reintentar', async () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 jugador' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar 1 jugador' })).toBeTruthy())
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Juan')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('avisa los nombres repetidos y lo que no es una lista', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Ana\nana, 12\nLuis' } })
    expect(screen.getByRole('note').textContent).toBe('Repetido en la lista: Ana')
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: ', 12' } })
    expect(screen.getByRole('alert').textContent).toMatch(/No encontramos nombres/)
    expect(screen.queryByRole('button', { name: /Agregar/ })).toBeNull()
  })
})

describe('AgregarVarios — lo que no entra y lo que se lanzaría dos veces', () => {
  it('cerrar y reabrir la hoja a mitad del lote no permite lanzarlo otra vez', async () => {
    let terminar: (r: ResultadoDeInscribir) => void = () => {}
    const onInscribirBatch = vi.fn(() => new Promise<ResultadoDeInscribir>((res) => { terminar = res }))
    render(<PanelConHoja onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan\nAna' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))

    fireEvent.click(screen.getByRole('button', { name: 'hoja' })) // se cierra
    fireEvent.click(screen.getByRole('button', { name: 'hoja' })) // se reabre
    const boton = screen.getByRole('button', { name: 'Agregando…' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).readOnly).toBe(true)
    fireEvent.click(boton)
    expect(onInscribirBatch).toHaveBeenCalledTimes(1)

    await act(async () => { terminar({ agregados: 2, fallidas: [] }) })
    expect(screen.getByRole('status').textContent).toBe('2 agregados')
  })

  it('éxito parcial: quedan escritos solo los que no entraron, cada uno con su motivo', async () => {
    const onInscribirBatch: Inscribir = async () => ({
      agregados: 2,
      fallidas: [{ name: 'Pedro', hcp: -2, motivo: 'sin conexión; revisa si ya aparece inscrito antes de reintentar' }],
    })
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan, 18.4\nAna\nPedro, +2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 3 jugadores' }))

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('2 de 3 agregados'))
    expect(screen.getByRole('status').textContent).toContain('Pedro: sin conexión; revisa si ya aparece inscrito')
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Pedro, +2')
  })

  it('si el reintento tampoco entra, no queda a la vista el resultado del lote anterior', async () => {
    const onInscribirBatch = vi.fn<Inscribir>()
      .mockResolvedValueOnce({ agregados: 1, fallidas: [{ name: 'Pedro', hcp: null, motivo: 'no se pudo inscribir' }] })
      .mockResolvedValueOnce({ agregados: 0, fallidas: [{ name: 'Pedro', hcp: null, motivo: 'no se pudo inscribir' }] })
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan\nPedro' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('1 de 2 agregados'))

    await new Promise(resolve => setTimeout(resolve, TAP_COOLDOWN_MS))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 jugador' }))
    await waitFor(() => expect(onInscribirBatch).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Pedro')
  })

  it('un índice fuera de rango se marca antes de enviar y no deja agregar', () => {
    const onInscribirBatch = vi.fn(ninguno)
    render(<Montar onInscribirBatch={onInscribirBatch} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan, 184\nAna, 12' } })
    expect(screen.getByRole('list', { name: 'Se agregan' }).textContent).toContain('fuera de rango')
    expect(screen.getByRole('alert').textContent).toMatch(/Corrige el índice fuera de rango/)
    const boton = screen.getByRole('button', { name: 'Agregar 2 jugadores' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    fireEvent.click(boton)
    expect(onInscribirBatch).not.toHaveBeenCalled()
  })

  it('"Pérez, Juan" se lee al derecho, y no se agrega hasta confirmarlo o usar lo de antes de la coma', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Pérez, Juan\nAna, ana@x.com, 12' } })
    expect(screen.getByRole('list', { name: 'Se agregan' }).textContent).toContain('Juan Pérez')
    expect(screen.getByRole('note').textContent).not.toContain('Ana')
    expect((screen.getByRole('button', { name: 'Agregar 2 jugadores' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Sí, son sus nombres' }))
    expect(screen.queryByRole('note')).toBeNull()
    expect((screen.getByRole('button', { name: 'Agregar 2 jugadores' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Pérez, Juan' } })
    fireEvent.click(screen.getByRole('button', { name: 'No, usar lo de antes de la coma' }))
    expect(screen.getByRole('list', { name: 'Se agregan' }).textContent).not.toContain('Juan')
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('un índice sin su coma se arregla en un toque', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan, 185\nAna, 12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Usar 18.5' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByRole('button', { name: 'Agregar 2 jugadores' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('repetidos: un toque deja uno de cada uno, el que trae índice', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Ana\nLuis\nana, 12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Dejar uno de cada uno' }))
    expect((screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement).value).toBe('Luis\nana, 12')
  })
})

describe('AgregarVarios — el tee de toda la lista', () => {
  const TEES = [
    { id: 'az', nombre: 'azul', genero: 'M', rating: 71.9, slope: 132 }, { id: 'rv', nombre: 'rojo', genero: 'M', rating: 67.1, slope: 118 },
    { id: 'rd', nombre: 'rojo', genero: 'F', rating: 72.4, slope: 128 },
  ] as unknown as CourseTeeRow[]
  const conTees = (onInscribirBatch: Inscribir, teeId: string | null = null) => render(
    <ProveedorDeTeesDelAlta value={{ courseTees: TEES, teeId }}><Montar onInscribirBatch={onInscribirBatch} /></ProveedorDeTeesDelAlta>)
  const todos = () => vi.fn<Inscribir>(async (e) => ({ agregados: e.length, fallidas: [] }))

  it('sin tee por defecto, pide uno antes de agregar y va con todos; el escrito en una línea manda', async () => {
    const inscribir = todos()
    conTees(inscribir)
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan, 18.4\nAna, 12, rojo damas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await waitFor(() => expect(screen.getByText('Elige el tee de salida.')).toBeTruthy())
    expect(inscribir).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: /Azul/ }))
    await new Promise((r) => setTimeout(r, TAP_COOLDOWN_MS + 50))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 jugadores' }))
    await waitFor(() => expect(inscribir).toHaveBeenCalledWith([{ name: 'Juan', hcp: 18.4, teeId: 'az' }, { name: 'Ana', hcp: 12, teeId: 'rd' }]))
  })

  it('con tee por defecto no pide nada ni lo fija: si cambia el del torneo, lo siguen', async () => {
    const inscribir = todos()
    conTees(inscribir, 'az')
    fireEvent.change(screen.getByLabelText(/Pega una lista/), { target: { value: 'Juan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 jugador' }))
    await waitFor(() => expect(inscribir).toHaveBeenCalledWith([{ name: 'Juan', hcp: null }]))
  })
})

describe('AgregarVarios — tee, reservas y equipos escritos en la lista', () => {
  const tee = (id: string, nombre: string, genero: string) => ({ id, nombre, genero, rating: 70, slope: 120, yardaje_total: 6000 }) as CourseTeeRow
  const TEES = [tee('rm', 'rojo', 'M'), tee('rf', 'rojo', 'F')]
  const campo = () => screen.getByLabelText(/Pega una lista/) as HTMLTextAreaElement
  const pegar = (value: string) => fireEvent.change(campo(), { target: { value } })
  const boton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

  /** Lo que hace `usePlayers` en el panel: publica su alta para la lista que trae los equipos. */
  function Publicar({ alta }: { alta: (e: LineaDeLaLista[], categoria: string) => Promise<ResultadoDeInscribir> }) {
    const ref = useContextoDelPanel()?.altaDeLote
    useEffect(() => { if (ref) ref.current = alta }, [ref, alta])
    return null
  }
  function Copa({ alta, elegido }: { alta: (e: LineaDeLaLista[], c: string) => Promise<ResultadoDeInscribir>; elegido: Inscribir }) {
    const lote = useLoteDelAlta()
    const torneo = { id: 't', format: 'match_play' } as unknown as Tournament
    const categorias = [{ id: 'jr', name: 'Junior' }, { id: 'sr', name: 'Senior' }] as unknown as Category[]
    return (
      <ProveedorDelPanel tournament={torneo} categorias={categorias}>
        <Publicar alta={alta} />
        <AgregarVarios lote={lote} onInscribirBatch={elegido} hcpCalcMode="whs" campoEquipo={<p>elige equipo</p>} />
      </ProveedorDelPanel>
    )
  }
  const todos = async (e: LineaDeLaLista[]) => ({ agregados: e.length, fallidas: [] })

  it('un rojo sin carta no se agrega hasta decir cuál es', () => {
    render(<ProveedorDeTeesDelAlta value={{ courseTees: TEES, teeId: 'rm' }}><Montar onInscribirBatch={ninguno} /></ProveedorDeTeesDelAlta>)
    pegar('Ana Soto, 12, rojo\nEva Ríos, 8, rojo')
    expect(boton('Agregar 2 jugadores').disabled).toBe(true)
    fireEvent.click(boton('Todos de damas'))
    expect(campo().value).toBe('Ana Soto, 12, Rojo Damas\nEva Ríos, 8, Rojo Damas')
    expect(boton('Agregar 2 jugadores').disabled).toBe(false)
  })

  it('las reservas no entran calladas', () => {
    render(<Montar onInscribirBatch={ninguno} />)
    pegar('Ana Soto\nReservas:\nLuis Vera')
    expect(boton('Agregar 2 jugadores').disabled).toBe(true)
    fireEvent.click(boton('Quitarlos'))
    expect(boton('Agregar 1 jugador').disabled).toBe(false)
  })

  it('copa: los dos equipos en una sola lista, sin elegir equipo arriba', async () => {
    const alta = vi.fn(todos), elegido = vi.fn(todos)
    render(<Copa alta={alta} elegido={elegido} />)
    expect(screen.getByText('elige equipo')).toBeTruthy()
    pegar('Junior:\nAna Soto, 12\nSenior:\nLuis Vera, 8')
    expect(screen.queryByText('elige equipo')).toBeNull()
    fireEvent.click(boton('Agregar 2 jugadores'))
    await waitFor(() => expect(alta).toHaveBeenCalledTimes(1))
    expect(alta.mock.calls[0][0].map((l) => l.categoriaId)).toEqual(['jr', 'sr'])
    expect(elegido).not.toHaveBeenCalled()
  })

  it('copa: un título que no es de ninguno de los dos equipos pregunta cuál es', () => {
    render(<Copa alta={todos} elegido={todos} />)
    pegar('Junior:\nAna Soto\nVeteranos:\nLuis Vera')
    expect(boton('Agregar 2 jugadores').disabled).toBe(true)
    fireEvent.click(boton('Senior'))
    expect(campo().value).toBe('Junior:\nAna Soto\nSenior:\nLuis Vera')
    expect(boton('Agregar 2 jugadores').disabled).toBe(false)
  })
})

describe('leerListaPegada', () => {
  it('escribirLinea devuelve lo que vuelve a leerse igual (plus incluido)', () => {
    for (const l of [{ name: 'Ana', hcp: null }, { name: 'Juan', hcp: 18.4 }, { name: 'Pedro', hcp: -2 }]) {
      expect(leerListaPegada(escribirLinea(l)).lineas).toEqual([l])
    }
  })

  it('cada repetido se nombra una vez, con la forma de su primera aparición', () => {
    expect(leerListaPegada('Ana\nLuis\nANA\nluis\nPedro').repetidos).toEqual(['Ana', 'Luis'])
    expect(leerListaPegada('\n\nAna, 3\n').lineas).toEqual([{ name: 'Ana', hcp: 3 }])
  })
})

describe('AgregarVarios — double tap', () => {
  it('sends the list once even before `agregando` reaches the button', () => {
    const noop = () => {}
    const onInscribirBatch = vi.fn<Inscribir>(() => new Promise(() => {}))
    render(
      <AgregarVarios
        lote={{ texto: 'Juan Pérez, 18.4\nAna Soto', setTexto: noop, resultado: null, setResultado: noop, agregando: false, setAgregando: noop }}
        onInscribirBatch={onInscribirBatch} hcpCalcMode="whs"
      />,
    )
    const boton = screen.getByRole('button', { name: 'Agregar 2 jugadores' })
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(onInscribirBatch).toHaveBeenCalledTimes(1)
  })
})

describe('«Traer jugadores de otro torneo» es la alternativa: al final y plegada (Juanjo, 18-dic)', () => {
  const delEvento: TorneoParaTraer[] = [{ id: 'e', nombre: 'Ryder', delEvento: true, repetido: false, jugadores: [
    { nombre: 'Ana Soto', userId: null, hcp: 12, teeId: null, pierdeHcp: false, categoria: null },
  ] }]
  const torneo = { id: 't', slug: 't', format: 'stroke_play' } as unknown as Tournament

  it('en la hoja va después de la lista para pegar, plegado', () => {
    render(<ProveedorDelPanel tournament={torneo} torneosParaTraer={delEvento}><Montar onInscribirBatch={ninguno} /></ProveedorDelPanel>)
    const lista = screen.getByLabelText('Pega una lista, un jugador por línea')
    const traer = screen.getByText('Traer jugadores de otro torneo')
    expect(lista.compareDocumentPosition(traer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(traer.closest('details')?.open).toBe(false)
  })

  it('en la pestaña la caja de la lista no lo dibuja: va más abajo, después de «Agregar jugador»', () => {
    render(
      <ProveedorDelPanel tournament={torneo} torneosParaTraer={delEvento}>
        <EnLaPestana.Provider value><Montar onInscribirBatch={ninguno} /></EnLaPestana.Provider>
      </ProveedorDelPanel>,
    )
    expect(screen.queryByText('Traer jugadores de otro torneo')).toBeNull()
  })
})
