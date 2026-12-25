'use client'

// La siembra de la llave antes de iniciar (D2: por índice + ajuste a mano; D3: el índice de la inscripción). `ListaDeLaSiembra` la muestra; la hoja
// `AjustarSiembraSheet` la reordena con subir/bajar (44 px) y la guarda armando la llave en ese orden.

import type { ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { formatearIndice, MARCA_SIN_HANDICAP } from '@/golf/handicap-index-range'
import type { InscritoDeLaLlave } from '@/lib/data/tournaments/llave-del-panel'
import { FONT_SIZE } from '@/lib/font-size'


function Fila({ numero, jugador, children }: { numero: number; jugador: InscritoDeLaLlave; children?: ReactNode }) {
  return (
    <li data-testid="siembra-fila" style={{ minHeight: '48px', display: 'flex', alignItems: 'center', gap: '12px', padding: '0 4px 0 12px', borderTop: numero === 1 ? undefined : '1px solid var(--border)' }}>
      <span className="num" style={{ flex: 'none', minWidth: '20px', fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--text-2)', textAlign: 'center' }}>{numero}</span>
      <span style={{ flex: 1, minWidth: 0, padding: '6px 0', fontSize: FONT_SIZE.body, lineHeight: 1.25, fontWeight: 500, color: 'var(--text)', overflowWrap: 'normal', wordBreak: 'normal' }}>{jugador.nombre}</span>
      <span className="num" aria-label={`Índice ${jugador.indice != null ? formatearIndice(jugador.indice) : MARCA_SIN_HANDICAP}`} style={{ flex: 'none', fontSize: FONT_SIZE.small, color: 'var(--text-2)', paddingRight: children ? 0 : '8px' }}>{jugador.indice != null ? formatearIndice(jugador.indice) : MARCA_SIN_HANDICAP}</span>
      {children}
    </li>
  )
}

const LISTA = { listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--border-md)', borderRadius: '12px', background: 'var(--bg-surface)', overflow: 'hidden' } as const

export function ListaDeLaSiembra({ jugadores }: { jugadores: readonly InscritoDeLaLlave[] }) {
  return (
    <ol aria-label="Siembra" style={LISTA}>
      {jugadores.map((j, i) => <Fila key={j.id} numero={i + 1} jugador={j} />)}
    </ol>
  )
}

const BOTON_MOVER = {
  width: '44px', height: '44px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
  border: 0, borderRadius: '10px', background: 'transparent', color: 'var(--text)', cursor: 'pointer',
} as const

export function AjustarSiembraSheet({ abierto, orden, jugadores, guardando, armada, onMover, onCerrar, onGuardar }: {
  abierto: boolean
  orden: readonly string[] | null
  jugadores: readonly InscritoDeLaLlave[]
  guardando: boolean
  /** La llave ya está armada: guardar la re-arma (pide confirmación). */
  armada: boolean
  onMover: (id: string, paso: -1 | 1) => void
  onCerrar: () => void
  onGuardar: () => void
}) {
  const porId = new Map(jugadores.map((j) => [j.id, j]))
  const enOrden = (orden ?? []).map((id) => porId.get(id)).filter((j): j is InscritoDeLaLlave => j != null)
  return (
    <BottomSheet
      abierto={abierto}
      onCerrar={onCerrar}
      etiqueta="Ajustar siembra"
      pie={(
        <Button type="button" fullWidth loading={guardando} disabled={guardando} data-testid="siembra-guardar" onClick={onGuardar}>
          {armada ? 'Re-armar con este orden' : 'Armar con este orden'}
        </Button>
      )}
    >
      <h2 style={{ margin: '0 0 16px', fontSize: FONT_SIZE.h2, fontWeight: 700, color: 'var(--text)' }}>Ajustar siembra</h2>
      <ol aria-label="Siembra" style={LISTA}>
        {enOrden.map((j, i) => (
          <Fila key={j.id} numero={i + 1} jugador={j}>
            <button type="button" aria-label={`Subir a ${j.nombre}`} data-testid="siembra-subir" disabled={i === 0} onClick={() => onMover(j.id, -1)} style={{ ...BOTON_MOVER, opacity: i === 0 ? 0.35 : 1, cursor: i === 0 ? 'default' : 'pointer' }}>
              <ChevronUp size={22} strokeWidth={2} aria-hidden />
            </button>
            <button type="button" aria-label={`Bajar a ${j.nombre}`} data-testid="siembra-bajar" disabled={i === enOrden.length - 1} onClick={() => onMover(j.id, 1)} style={{ ...BOTON_MOVER, opacity: i === enOrden.length - 1 ? 0.35 : 1, cursor: i === enOrden.length - 1 ? 'default' : 'pointer' }}>
              <ChevronDown size={22} strokeWidth={2} aria-hidden />
            </button>
          </Fila>
        ))}
      </ol>
    </BottomSheet>
  )
}
