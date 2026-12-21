'use client'

import { useState, type ReactNode } from 'react'
import { FilaDelPanel, type AccionDeLaFila } from './FilaDelPanel'
import { EncabezadoDeSeccion } from './SeccionParaJugar'

export interface FilaOpcional {
  clave: string
  titulo: string
  detalle: ReactNode
  /** Lo que se abre debajo de la fila al tocarla (lo que hoy hace eso, tal cual); sin esto, `ir`. */
  contenido?: ReactNode
  /** Sin `contenido`: adónde lleva. */
  ir?: AccionDeLaFila
  fin?: 'flecha' | 'mas'
}

/** «Si lo necesitas · Opcional»: filas sin círculo de estado; cada una abre lo suyo o lleva adonde se hace. */
export function SeccionSiLoNecesitas({ filas }: { filas: FilaOpcional[] }) {
  const [abierta, setAbierta] = useState<string | null>(null)
  return (
    <section aria-labelledby="panel-si-lo-necesitas" data-testid="panel-si-lo-necesitas">
      <EncabezadoDeSeccion id="panel-si-lo-necesitas" titulo="Si lo necesitas" pildora="Opcional" />
      {filas.map((f) => {
        const id = `panel-opcional-${f.clave}`
        const expandida = abierta === f.clave
        const accion: AccionDeLaFila = f.contenido
          ? { tipo: 'tocar', onTocar: () => setAbierta(expandida ? null : f.clave), expandida, controla: id }
          : f.ir ?? { tipo: 'info' }
        return (
          <div key={f.clave}>
            <FilaDelPanel testId={`fila-${f.clave}`} titulo={f.titulo} detalle={f.detalle} accion={accion} fin={f.fin} />
            {/* Siempre presente (`aria-controls` apunta a algo que existe); plegado, `hidden`. */}
            {f.contenido && <div id={id} hidden={!expandida} style={{ padding: '8px 0 16px' }}>{expandida ? f.contenido : null}</div>}
          </div>
        )
      })}
    </section>
  )
}
