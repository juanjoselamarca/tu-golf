'use client'

// La lista de rondas de la pestaña Rondas, por mes, con los filtros Todas · 18 hoyos · 9 hoyos (cada uno de 44 px:
// se usa con una mano entre hoyos) y, en la misma fila a la derecha, «Historial». Las tres listas ya vienen armadas del servidor (`armarRondasVM`); aquí solo se
// elige cuál se ve. Cada fila lleva a la tarjeta de esa ronda.
import { useState } from 'react'
import Link from 'next/link'
import { FILTROS_DE_RONDAS, type FiltroDeRondas, type RondasVM } from '@/lib/mi-golf/view-models'
import { detalleDeFilaDeRonda, notaDelGross, NOMBRE_DEL_FILTRO, textoSinRondasDelFiltro } from '@/lib/mi-golf/rondas-torneos-presentacion'
import { RUTA_HISTORIAL, rutaDeRondaDelHistorial } from '@/lib/rutas'
import { ChevronRight } from '@/components/icons'
import { ENLACE, EscudoDelClub, SECUNDARIO } from '../resumen/piezas'

type PorFiltro = Extract<RondasVM['lista'], { estado: 'ok' }>['porFiltro']

function Filtros({ activo, cambiar }: { activo: FiltroDeRondas; cambiar: (f: FiltroDeRondas) => void }) {
  return (
    <div role="group" aria-label="Filtrar rondas" style={{ display: 'flex', gap: 20, marginTop: 24, borderBottom: '1px solid var(--surface-border-strong)' }}>
      {FILTROS_DE_RONDAS.map((f) => {
        const on = f === activo
        return (
          <button
            key={f}
            type="button"
            aria-pressed={on}
            onClick={() => cambiar(f)}
            style={{
              minHeight: 44, minWidth: 44, padding: 0, marginBottom: -1, background: 'none', border: 'none', cursor: 'pointer',
              borderBottom: `2px solid ${on ? 'var(--text)' : 'transparent'}`, fontFamily: 'inherit', fontSize: 14,
              fontWeight: on ? 600 : 500, color: on ? 'var(--text)' : 'var(--text-2)',
            }}
          >
            {NOMBRE_DEL_FILTRO[f]}
          </button>
        )
      })}
      {/* Al historial, donde se ven y se editan las rondas. «Historial» y no «Todas las rondas»: no compite con el filtro «Todas». */}
      <Link href={RUTA_HISTORIAL} data-testid="mg-rondas-historial" style={{ ...ENLACE, marginLeft: 'auto', marginBottom: -1, gap: 2 }}>
        Historial
        <ChevronRight aria-hidden size={18} strokeWidth={1.75} />
      </Link>
    </div>
  )
}

export function ListaDeRondas({ porFiltro }: { porFiltro: PorFiltro }) {
  const [filtro, setFiltro] = useState<FiltroDeRondas>('todas')
  const meses = porFiltro[filtro]
  return (
    <>
      <Filtros activo={filtro} cambiar={setFiltro} />
      {meses.length === 0 && filtro !== 'todas' && (
        <p style={{ ...SECUNDARIO, margin: '24px 0 0' }}>{textoSinRondasDelFiltro(filtro)}</p>
      )}
      {meses.map((m) => (
        <section key={m.mes} aria-labelledby={`mg-mes-${m.mes}`}>
          <h2 id={`mg-mes-${m.mes}`} style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)', margin: '24px 0 0' }}>{m.rotulo}</h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {m.rondas.map((r) => {
              const nota = notaDelGross(r)
              return (
              <li key={r.id} style={{ borderBottom: '1px solid var(--surface-border)' }}>
                <Link
                  href={rutaDeRondaDelHistorial(r.id)}
                  data-testid="mg-ronda-fila"
                  style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '12px 0', textDecoration: 'none' }}
                >
                  <EscudoDelClub club={r.club} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>{r.club.nombre}</b>
                    <span style={SECUNDARIO}>{detalleDeFilaDeRonda(r)}</span>
                  </span>
                  <span style={{ minWidth: 44, textAlign: 'right' }}>
                    <span className="num" style={{ display: 'block', fontSize: 24, fontWeight: 600, lineHeight: 1, color: 'var(--text)' }}>
                      {r.gross}
                    </span>
                    {nota && <span data-testid="mg-ronda-nota" style={{ ...SECUNDARIO, display: 'block', fontSize: 13, marginTop: 4 }}>{nota}</span>}
                  </span>
                </Link>
              </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}
