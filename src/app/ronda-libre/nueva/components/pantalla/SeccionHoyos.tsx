'use client'

import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { botonDeOroStyle, opcionSueltaStyle, tituloDeGrupoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { CourseLoop } from '@/lib/data/ronda-libre-nueva'
import { recorridosDeLaRonda, tocarNueve, type MitadDeCancha } from '@/golf/ronda-libre/forma-de-la-ronda'
import { OpcionesEnFila } from './OpcionesEnFila'
import { LineaConCambiar, Seccion } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  esMultiRecorrido: boolean
  loops: CourseLoop[]
  recorridosElegidos: string[]
  onElegirRecorridos: (recorridos: string[]) => void
  hoyosElegidos: 9 | 18
  onElegirHoyos: (n: 9 | 18) => void
  mitad: MitadDeCancha
  onElegirMitad: (m: MitadDeCancha) => void
  /** Hoyos de la ronda (`formaDeLaRonda`): la grilla de la salida simultánea llega hasta ahí. */
  holes: number
  hoyoInicio: number
  onElegirHoyoDeSalida: (hoyo: number) => void
}

/**
 * La segunda línea de cada nueve con 18 hoyos: qué hoyos de la ronda es («1 al 9», «10 al 18»), según el orden en
 * que se tocaron. Sin línea mientras no está elegido, y con 9 hoyos (es el único).
 */
function hoyosDelNueve(loops: CourseLoop[], elegidos: readonly string[], recorrido: string): string | undefined {
  const idx = elegidos.indexOf(recorrido)
  if (idx < 0) return undefined
  const hoyosDe = (r: string) => loops.find(l => l.recorrido === r)?.holes ?? 9
  const desde = elegidos.slice(0, idx).reduce((suma, r) => suma + hoyosDe(r), 0) + 1
  return `${desde} al ${desde + hoyosDe(recorrido) - 1}`
}

/**
 * Cuántos hoyos y desde dónde (boceto 14). Primero «18 · 9», en todas las canchas. Cancha de 18: con 9, la vuelta.
 * Cancha de 27 o 36: «Recorrido» con sus nueves, que se tocan en el orden en que se juegan (dos para 18, uno para 9).
 * La salida simultánea es una línea que casi nadie toca, solo con 18: en 9, la vuelta o el nueve ya dicen dónde se
 * empieza.
 */
export function SeccionHoyos(p: Props) {
  const [eligiendoSalida, setEligiendoSalida] = useState(false)
  const conSalida = p.hoyosElegidos === 18
  const elegidos = recorridosDeLaRonda(p.loops, p.recorridosElegidos, p.hoyosElegidos)

  return (
    <Seccion id="nueva-ronda-hoyos" titulo="Hoyos">
      <OpcionesEnFila
        tituloId="nueva-ronda-hoyos"
        opciones={[{ valor: '18', texto: '18 hoyos' }, { valor: '9', texto: '9 hoyos' }]}
        valor={String(p.hoyosElegidos) as '18' | '9'}
        onElegir={v => p.onElegirHoyos(v === '9' ? 9 : 18)}
      />
      {p.esMultiRecorrido ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h3 id="nueva-ronda-recorrido" style={{ ...tituloDeGrupoStyle, marginTop: 4 }}>Recorrido</h3>
          <OpcionesEnFila
            tituloId="nueva-ronda-recorrido"
            columnas={Math.min(p.loops.length, 4)}
            opciones={p.loops.map(l => ({
              valor: l.recorrido,
              texto: l.recorrido,
              detalle: p.hoyosElegidos === 18 ? hoyosDelNueve(p.loops, elegidos, l.recorrido) : undefined,
            }))}
            valor={elegidos}
            onElegir={r => p.onElegirRecorridos(tocarNueve(elegidos, r, p.hoyosElegidos))}
          />
        </div>
      ) : p.hoyosElegidos === 9 && (
        <OpcionesEnFila
          tituloId="nueva-ronda-hoyos"
          opciones={[
            { valor: 'front', texto: '1ª vuelta', detalle: '1 al 9' },
            { valor: 'back', texto: '2ª vuelta', detalle: '10 al 18' },
          ]}
          valor={p.mitad}
          onElegir={p.onElegirMitad}
        />
      )}

      {conSalida && (
        <LineaConCambiar onCambiar={() => setEligiendoSalida(true)} etiqueta="Cambiar el hoyo de salida (salida simultánea)">
          {p.hoyoInicio === 1 ? 'Empiezan en el hoyo 1' : `Salida simultánea · empiezan en el hoyo ${p.hoyoInicio}`}
        </LineaConCambiar>
      )}

      <BottomSheet abierto={eligiendoSalida} onCerrar={() => setEligiendoSalida(false)} etiqueta="¿En qué hoyo empiezan?">
        <h2 style={{ margin: '0 0 6px', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>¿En qué hoyo empiezan?</h2>
        <p style={{ margin: '0 0 16px', fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>
          Salida simultánea: cada grupo parte en un hoyo distinto.
        </p>
        <div role="group" aria-label="Hoyo de salida" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(48px, 1fr))', gap: 8 }}>
          {Array.from({ length: Math.max(p.holes, 1) }, (_, i) => i + 1).map(h => (
            <button
              key={h}
              type="button"
              aria-pressed={h === p.hoyoInicio}
              aria-label={`Hoyo ${h}`}
              onClick={() => { p.onElegirHoyoDeSalida(h); setEligiendoSalida(false) }}
              style={{ ...opcionSueltaStyle(h === p.hoyoInicio), minHeight: 48, padding: 0, minWidth: 0, fontVariantNumeric: 'tabular-nums' }}
            >
              {h}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setEligiendoSalida(false)} style={{ ...botonDeOroStyle(true, false), marginTop: 20 }}>
          Listo
        </button>
      </BottomSheet>
    </Seccion>
  )
}
