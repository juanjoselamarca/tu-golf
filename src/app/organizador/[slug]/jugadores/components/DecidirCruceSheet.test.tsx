// @vitest-environment jsdom
// «Decidir el match»: la línea bajo el título dice por qué lo decide el comité (sin traducir la jerga) y la
// instrucción «Elige quién pasa» vive solo en el botón apagado.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { FilaDeLaLlave } from '@/app/torneo/[slug]/en-vivo/formats/llave/llave-texto'
import { DecidirCruceSheet, motivoDeLaDecision } from './DecidirCruceSheet'

describe('motivoDeLaDecision', () => {
  it('una línea por decisión, sin repetir la instrucción del botón', () => {
    expect(motivoDeLaDecision('desempate')).toBe('Terminó AS.')
    expect(motivoDeLaDecision('walkover')).toBe('Se decide por walkover.')
    expect(motivoDeLaDecision('retiro')).toBe('Se decide por retiro.')
    // Nadie se retiró: no dice «por retiro» ni «por comite».
    expect(motivoDeLaDecision('comite')).toBe('El match no terminó.')
  })
})

describe('DecidirCruceSheet', () => {
  const fila = {
    clave: 'm0',
    cruce: { a: { id: 'A', nombre: 'Ana Pérez', siembra: 1 }, b: { id: 'B', nombre: 'Bea Soto', siembra: 4 } },
  } as unknown as FilaDeLaLlave
  const abrir = (onConfirmar = vi.fn()) => {
    render(<DecidirCruceSheet fila={fila} decision="comite" fueraDe={() => null} guardando={false} onCerrar={() => {}} onConfirmar={onConfirmar} />)
    return onConfirmar
  }

  it('sin elegir: el botón dice «Elige quién pasa», apagado con el token del panel (claro y oscuro), y no confirma', () => {
    const onConfirmar = abrir()
    expect(screen.getByTestId('decidir-motivo').textContent).toBe('El match no terminó.')
    const boton = screen.getByTestId('decidir-confirmar') as HTMLButtonElement
    expect(boton.textContent).toBe('Elige quién pasa')
    expect(boton.disabled).toBe(true)
    expect(boton.style.background).toBe('var(--panel-boton-apagado)')
    expect(boton.style.color).toBe('var(--text-2)')
    fireEvent.click(boton)
    expect(onConfirmar).not.toHaveBeenCalled()
  })

  it('con un jugador elegido: dorado, dice quién pasa y confirma con él', () => {
    const onConfirmar = abrir()
    fireEvent.click(screen.getAllByTestId('decidir-opcion')[1])
    const boton = screen.getByTestId('decidir-confirmar') as HTMLButtonElement
    expect(boton.disabled).toBe(false)
    expect(boton.textContent).toBe('Pasa Bea Soto')
    expect(boton.style.background).toBe('var(--brand)')
    fireEvent.click(boton)
    expect(onConfirmar).toHaveBeenCalledWith('B')
  })
})
