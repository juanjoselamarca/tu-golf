'use client'

// src/app/organizador/nuevo/pasos/OpcionesDeRecorrido.tsx
//
// Paso «Cancha» con un club de varios recorridos (diseño v4, pantalla 11): «Cancha» (cada ficha entera del club, p. ej.
// Antigua / Nueva, y «Combinar») y, al combinar, el recorrido de cada nueve con su bandera: «Front 9 · Out» y
// «Back 9 · In». Un Back 9 sin ficha FedeGolf para esa combinación (o el mismo nueve) se ve deshabilitado. Con 9 hoyos
// se elige un solo recorrido (el nueve que se juega). Todo lo decide `recorridosDelClub`; esta vista solo lo pinta y
// devuelve la ficha elegida.

import {
  combinacion, combinacionAlCambiarIda, combinacionAlCombinar, vueltaPosible, type RecorridosDelClub,
} from '@/golf/courses/recorridos-del-club'
import { NOMBRE_DEL_NUEVE } from '@/golf/torneo/dos-formatos'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { ayudaPasoStyle, opcionSueltaStyle, opcionesSueltasStyle, tituloDeGrupoStyle } from './estilos'

/** Más de esto y la opción no cabe de a tres en 390 px: van una debajo de otra. */
const LARGO_MAXIMO_EN_FILA = 12

export function OpcionesDeRecorrido({ recorridos, hoyos, onElegir }: {
  recorridos: RecorridosDelClub
  hoyos: number
  /** La ficha elegida; `combinada` si es una combinación de nueves (con 9 hoyos se juega su Front 9). */
  onElegir: (courseId: string, combinada: boolean) => void
}) {
  const { canchas, nueves, combinaciones, eleccion } = recorridos
  const combinando = eleccion.tipo === 'combinar'
  const ida = eleccion.tipo === 'combinar' ? eleccion.ida : null
  const vuelta = eleccion.tipo === 'combinar' ? eleccion.vuelta : null
  const hayCombinar = combinaciones.length > 0
  // Solo combinaciones (Brisas): «Cancha» tendría una sola opción; se va directo a los nueves.
  const conFilaCancha = canchas.length > 0

  const opcionesCancha = [
    ...canchas.map((c) => ({ clave: c.id, nombre: c.nombre, elegida: eleccion.tipo === 'cancha' && eleccion.nombre === c.nombre, elegir: () => onElegir(c.id, false) })),
    ...(hayCombinar ? [{
      clave: 'combinar',
      nombre: 'Combinar',
      elegida: combinando,
      elegir: () => {
        const c = combinando ? null : combinacionAlCombinar(recorridos)
        if (c) onElegir(c.id, true)
      },
    }] : []),
  ]
  const enColumna = opcionesCancha.some((o) => o.nombre.length > LARGO_MAXIMO_EN_FILA)

  const elegirIda = (n: string) => {
    const c = combinacionAlCambiarIda(recorridos, n, vuelta)
    if (c) onElegir(c.id, true)
  }

  return (
    <>
      {conFilaCancha && (
        <div style={columnaStyle} role="group" aria-labelledby="r-cancha-titulo">
          <span id="r-cancha-titulo" style={tituloDeGrupoStyle}>Cancha</span>
          <div style={enColumna ? columnaDeOpcionesStyle : opcionesSueltasStyle}>
            {opcionesCancha.map((o) => (
              <button key={o.clave} type="button" aria-pressed={o.elegida} style={opcionSueltaStyle(o.elegida)} onClick={o.elegir}>
                {o.nombre}
              </button>
            ))}
          </div>
        </div>
      )}

      {combinando && hoyos === 9 && (
        <FilaDeNueves
          id="r-recorrido"
          titulo="Recorrido"
          nueves={nueves}
          elegido={ida}
          posible={() => true}
          onElegir={elegirIda}
        />
      )}

      {combinando && hoyos !== 9 && (
        <>
          <FilaDeNueves
            id="r-front"
            titulo={NOMBRE_DEL_NUEVE[1]}
            conSufijo
            nueves={nueves}
            elegido={ida}
            posible={() => true}
            onElegir={elegirIda}
          />
          <FilaDeNueves
            id="r-back"
            titulo={NOMBRE_DEL_NUEVE[10]}
            conSufijo
            nueves={nueves}
            elegido={vuelta}
            posible={(n) => ida != null && vueltaPosible(recorridos, ida, n)}
            onElegir={(n) => {
              const c = ida ? combinacion(recorridos, ida, n) : null
              if (c) onElegir(c.id, true)
            }}
          />
        </>
      )}

      {combinando && (
        <p style={ayudaPasoStyle}>
          {unirNombres(nueves)} son nombres de recorrido, no de tee. El tee lo eliges para cada jugador.
        </p>
      )}
    </>
  )
}

function FilaDeNueves({ id, titulo, conSufijo = false, nueves, elegido, posible, onElegir }: {
  id: string
  titulo: string
  /** «Front 9 · Out · recorrido»: el sufijo dice que lo que se elige es un recorrido, no un tee. */
  conSufijo?: boolean
  nueves: string[]
  elegido: string | null
  posible: (nueve: string) => boolean
  onElegir: (nueve: string) => void
}) {
  return (
    <div style={columnaStyle} role="group" aria-labelledby={`${id}-titulo`}>
      <span id={`${id}-titulo`} style={tituloDeGrupoStyle}>
        {titulo}
        {conSufijo && <span style={sufijoStyle}> · recorrido</span>}
      </span>
      <div style={opcionesSueltasStyle}>
        {nueves.map((n) => {
          const deshabilitada = !posible(n)
          const elegida = elegido === n
          return (
            <button
              key={n}
              type="button"
              aria-pressed={elegida}
              aria-disabled={deshabilitada || undefined}
              aria-label={deshabilitada ? `${n} (no se puede combinar así)` : undefined}
              style={{ ...opcionSueltaStyle(elegida, deshabilitada), ...(deshabilitada ? deshabilitadaStyle : null), ...conIconoStyle }}
              onClick={() => { if (!deshabilitada) onElegir(n) }}
            >
              <IconoRecorrido />
              {n}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Bandera de recorrido (vocabulario de íconos v4): un recorrido es una bandera; un tee, un círculo de su color. */
function IconoRecorrido() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      <path d="M6 21V4" />
      <path d="M6 4h11l-3 4 3 4H6" />
    </svg>
  )
}

const columnaStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }

const columnaDeOpcionesStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }

const sufijoStyle: React.CSSProperties = { fontWeight: 400, color: 'var(--text-2)' }

const conIconoStyle: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }

/** El nueve que no se puede combinar así: borde punteado, como en el mockup. */
const deshabilitadaStyle: React.CSSProperties = { border: '1px dashed var(--campo, var(--border-md))', background: 'transparent' }
