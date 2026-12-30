'use client'

import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { botonDeOroStyle, opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { CourseLoop } from '@/lib/data/ronda-libre-nueva'
import type { MitadDeCancha } from '@/golf/ronda-libre/forma-de-la-ronda'
import { OpcionesEnFila } from './OpcionesEnFila'
import { LineaConCambiar, Seccion } from './Seccion'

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
 * Clave de una combinación de recorridos: en minúscula y ordenados, para que «Sur + Norte» y «Norte + Sur» sean la
 * misma. Solo compara; el tee de la combinación lo busca `teeEsDeLosRecorridos`.
 */
function claveDe(recorridos: string[]): string {
  return recorridos.map(r => r.toLowerCase()).sort().join('_')
}

/** Las combinaciones de dos recorridos de una cancha de 27 o 36 hoyos, en el orden del catálogo. */
export function combinacionesDeRecorridos(loops: CourseLoop[]) {
  const combos: { recorridos: string[]; holes: number; par: number; clave: string }[] = []
  for (let i = 0; i < loops.length; i++) {
    for (let j = i + 1; j < loops.length; j++) {
      const recorridos = [loops[i].recorrido, loops[j].recorrido]
      combos.push({ recorridos, holes: loops[i].holes + loops[j].holes, par: loops[i].par + loops[j].par, clave: claveDe(recorridos) })
    }
  }
  return combos
}

/**
 * Cuántos hoyos y desde dónde. Cancha de 18: «18 · 9» y, con 9, la vuelta. Cancha de 27 o 36: la combinación de
 * recorridos (cada una ya son 18). La salida simultánea es una línea que casi nadie toca, solo con la ronda completa:
 * en 9, la vuelta elegida ya dice dónde se empieza.
 */
export function SeccionHoyos(p: Props) {
  const [eligiendoSalida, setEligiendoSalida] = useState(false)
  const conSalida = p.esMultiRecorrido || p.hoyosElegidos === 18

  return (
    <Seccion id="nueva-ronda-hoyos" titulo={p.esMultiRecorrido ? 'Recorrido' : 'Hoyos'}>
      {p.esMultiRecorrido ? (
        <OpcionesEnFila
          tituloId="nueva-ronda-hoyos"
          columnas={1}
          opciones={combinacionesDeRecorridos(p.loops).map(c => ({
            valor: c.clave,
            texto: c.recorridos.join(' + '),
            detalle: `${c.holes} hoyos · par ${c.par}`,
          }))}
          valor={p.recorridosElegidos.length === 2 ? claveDe(p.recorridosElegidos) : null}
          onElegir={clave => {
            const combo = combinacionesDeRecorridos(p.loops).find(c => c.clave === clave)
            if (combo) p.onElegirRecorridos(combo.recorridos)
          }}
        />
      ) : (
        <>
          <OpcionesEnFila
            tituloId="nueva-ronda-hoyos"
            opciones={[{ valor: '18', texto: '18 hoyos' }, { valor: '9', texto: '9 hoyos' }]}
            valor={String(p.hoyosElegidos) as '18' | '9'}
            onElegir={v => p.onElegirHoyos(v === '9' ? 9 : 18)}
          />
          {p.hoyosElegidos === 9 && (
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
        </>
      )}

      {conSalida && (
        <LineaConCambiar onCambiar={() => setEligiendoSalida(true)} etiqueta="Cambiar el hoyo de salida (salida simultánea)">
          {p.hoyoInicio === 1 ? 'Empiezan en el hoyo 1' : `Salida simultánea · empiezan en el hoyo ${p.hoyoInicio}`}
        </LineaConCambiar>
      )}

      <BottomSheet abierto={eligiendoSalida} onCerrar={() => setEligiendoSalida(false)} etiqueta="¿En qué hoyo empiezan?">
        <h2 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 600, color: 'var(--text)' }}>¿En qué hoyo empiezan?</h2>
        <p style={{ margin: '0 0 16px', fontSize: 15, color: 'var(--text-2)' }}>
          Salida simultánea: cada grupo parte en un hoyo distinto.
        </p>
        <div role="group" aria-label="Hoyo de salida" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8 }}>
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
