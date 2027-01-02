'use client'

import type { ReactNode } from 'react'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { nombreDelJuego } from '../pantalla/juegos'
import { botonDeTextoStyle } from '../pantalla/Seccion'
import { CabeceraDeVista } from './CabeceraDeVista'
import { GuiaDelJuego } from './GuiaDelJuego'
import { PieDeVista } from './PieDeVista'

interface Props {
  nueva: NuevaRonda
  nav: Navegacion
  juego: 'timba' | 'skins'
  subtitulo: string
  onElegir: () => void
  /** El panel que arma el juego; `null` si no está elegido. */
  children: ReactNode
}

/**
 * Armar la Timba o el Skins. Se llega con el juego ya elegido; con «adelante» del navegador después de cambiar de formato no
 * lo está, y ahí el botón lo elige en vez de dejar la vista vacía.
 */
export function VistaDelJuego({ nueva, nav, juego, subtitulo, onElegir, children }: Props) {
  const nombre = nombreDelJuego(juego)
  return (
    <>
      <CabeceraDeVista titulo={nombre} onVolver={nav.cerrar} />
      <p style={{ margin: '-8px 0 0', fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }}>{subtitulo}</p>
      {children}
      <button type="button" onClick={() => nav.abrirHoja('como-se-juega')} style={{ ...botonDeTextoStyle, alignSelf: 'flex-start' }}>
        Cómo se juega
      </button>
      <GuiaDelJuego nueva={nueva} nav={nav} juego={juego} />
      <PieDeVista
        cta={{ texto: children ? 'Listo' : `Elegir ${nombre}`, habilitado: true, problema: null }}
        onSeguir={children ? () => nav.volverA('paso1') : onElegir}
      />
    </>
  )
}
