'use client'

import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { CuadradoDeEquipo } from './CuadradoDeEquipo'
import type { DondeSeArregla, FilaParaJugar } from '@/lib/data/tournaments/para-jugar'
import type { ParaJugar } from '../../hooks/useParaJugar'
import { PildoraSugerido } from '@/components/PildoraSugerido'
import { FilaDelPanel, TextoEnUnaLinea, type AccionDeLaFila } from './FilaDelPanel'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  /** null mientras se leen grupos y tees. */
  paraJugar: ParaJugar | null
  /** La lectura de grupos o tees falló (`errorDeLecturaDeInicio`). */
  errorDeLectura: { texto: string; onReintentar: () => void } | null
  /** Adónde lleva cada fila: la edición del torneo es otra pantalla; inscritos y grupos, pestañas del panel. */
  accionDe: (donde: DondeSeArregla) => AccionDeLaFila
}

/** «Para jugar · Obligatorio»: las filas de `filasParaJugar`, la única lista de lo que impide iniciar (regla 7). */
export function SeccionParaJugar({ paraJugar, errorDeLectura, accionDe }: Props) {
  return (
    <section aria-labelledby="panel-para-jugar" data-testid="panel-para-jugar">
      <EncabezadoDeSeccion id="panel-para-jugar" titulo="Para jugar" pildora="Obligatorio" llena
        cuenta={paraJugar ? `${paraJugar.avance.listas} de ${paraJugar.avance.total}` : null} />
      {paraJugar ? paraJugar.filas.map((f) => (
        <FilaDelPanel
          key={f.clave}
          testId={`fila-${f.clave}`}
          titulo={f.titulo}
          estado={f.estado}
          pendientes={f.pendientes}
          detalle={<DetalleDeLaFila fila={f} />}
          accion={accionDe(f.donde ?? 'editar')}
        />
      )) : errorDeLectura ? (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 64, fontSize: FONT_SIZE.small, color: 'var(--error-fg)' }}>
          <span>{errorDeLectura.texto}</span>
          <button type="button" onClick={errorDeLectura.onReintentar} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: FONT_SIZE.small, cursor: 'pointer' }}>Reintentar</button>
        </div>
      ) : (
        <p aria-busy="true" style={{ minHeight: 64, display: 'flex', alignItems: 'center', margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>Revisando…</p>
      )}
    </section>
  )
}

/** El detalle: los cuadrados de los equipos (si no falta nada en esa fila), el texto y la píldora «sugerido». */
function DetalleDeLaFila({ fila }: { fila: FilaParaJugar }) {
  if (fila.equipos && fila.estado !== 'falta') {
    return (
      <>
        {fila.equipos.map((q, i) => (
          <Fragment key={q.lado}>
            {i > 0 && <span style={{ color: 'var(--text-3)', flex: 'none' }}><span aria-hidden="true">·</span><span className="sr-only">, </span></span>}
            {/* Un nombre largo de equipo se corta con «…»; la cantidad, que es lo que importa, nunca. */}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <CuadradoDeEquipo lado={q.lado === 'a' ? 'A' : 'B'} />
              <TextoEnUnaLinea texto={q.nombre} />
              {/* El espacio que el gap no le da al lector de pantalla: «Azul 6», no «Azul6». */}
              <span style={{ flex: 'none' }}><span className="sr-only"> </span>{q.jugadores}</span>
            </span>
          </Fragment>
        ))}
      </>
    )
  }
  return (
    <>
      <TextoEnUnaLinea texto={fila.detalle} />
      {fila.sugerido && <PildoraSugerido />}
    </>
  )
}

/** «Para jugar [Obligatorio] · 3 de 5» / «Si lo necesitas [Opcional]». */
export function EncabezadoDeSeccion({ id, titulo, pildora, llena = false, cuenta = null }: {
  id: string; titulo: string; pildora: string; llena?: boolean; cuenta?: ReactNode
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '24px 0 4px' }}>
      <h2 id={id} style={{ fontSize: FONT_SIZE.body, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, margin: 0, color: 'var(--text)' }}>
        {titulo}
        <span style={{ ...PILDORA, ...(llena ? { background: 'var(--text)', color: 'var(--bg)' } : { border: '1px solid var(--border-md)', color: 'var(--text-2)' }) }}>{pildora}</span>
      </h2>
      {cuenta != null && <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{cuenta}</span>}
    </div>
  )
}

const PILDORA: CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 24, padding: '0 8px', borderRadius: 999, fontSize: FONT_SIZE.caption, fontWeight: 600 }
