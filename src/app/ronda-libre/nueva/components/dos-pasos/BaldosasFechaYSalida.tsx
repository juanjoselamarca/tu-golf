'use client'

import { ChevronDown } from '@/components/icons'
import { rotuloDelTramo, tramosDeLaRonda } from '@/golf/ronda-libre/forma-de-la-ronda'
import { FONT_SIZE } from '@/lib/font-size'
import { nombreDelDia } from '../../hooks/fecha-de-la-ronda'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { HojaDeFecha } from './HojaDeFecha'
import { HojaDeSalida } from './HojaDeSalida'

/**
 * Lo que casi nunca se toca: la fecha y el hoyo de salida, con su valor a la vista. Con 9 hoyos no hay salida: el nueve
 * elegido ya dice dónde se empieza.
 */
export function BaldosasFechaYSalida({ nueva, nav }: { nueva: NuevaRonda; nav: Navegacion }) {
  const { form, setup, forma, recorridos } = nueva
  const conSalida = form.hoyosElegidos === 18
  const hoy = new Date()
  return (
    <div style={{ display: 'grid', gridTemplateColumns: conSalida ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', gap: 8 }}>
      <Baldosa rotulo="Fecha" valor={nombreDelDia(form.fecha, hoy)} onAbrir={() => nav.abrirHoja('fecha')} />
      {conSalida && <Baldosa rotulo="Hoyo de salida" valor={String(forma.hoyoInicio)} onAbrir={() => nav.abrirHoja('salida')} />}

      <HojaDeFecha abierta={nav.hoja === 'fecha'} onCerrar={nav.cerrar} fecha={form.fecha} onFecha={form.setFecha} hoy={hoy} />
      <HojaDeSalida
        abierta={nav.hoja === 'salida' && conSalida}
        onCerrar={nav.cerrar}
        tramos={tramosDeLaRonda(setup.loops, recorridos, forma.holes).map(t => ({
          ...t, titulo: t.recorrido ? `${t.recorrido}, ${rotuloDelTramo(t)}` : rotuloDelTramo(t),
        }))}
        hoyo={forma.hoyoInicio}
        onHoyo={form.elegirHoyoDeSalida}
      />
    </div>
  )
}

function Baldosa({ rotulo, valor, onAbrir }: { rotulo: string; valor: string; onAbrir: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onAbrir}
      style={{
        appearance: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, minHeight: 56, minWidth: 0,
        padding: '6px 10px 6px 14px', borderRadius: 14, border: '1px solid var(--campo, var(--border-md))',
        background: 'var(--input-bg, var(--bg-surface))', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
      }}
    >
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>{rotulo}</span>{' '}
        <span style={{ display: 'block', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{valor}</span>
      </span>
      <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--text-2)' }} />
    </button>
  )
}
