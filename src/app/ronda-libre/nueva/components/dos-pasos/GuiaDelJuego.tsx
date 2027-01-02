'use client'

import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { BannerSkins } from '../skins/BannerSkins'
import { BannerTimba } from '../timba/BannerTimba'

/** «Cómo se juega» de la Timba o del Skins: los banners de siempre, como hoja de la navegación. */
export function GuiaDelJuego({ nueva, nav, juego }: { nueva: NuevaRonda; nav: Navegacion; juego: 'timba' | 'skins' | null }) {
  const abierta = nav.hoja === 'como-se-juega'
  return (
    <>
      <BannerTimba abierto={abierta && juego === 'timba'} onCerrar={nav.cerrar} proximamente={!nueva.timba.puedeElegir} />
      <BannerSkins abierto={abierta && juego === 'skins'} onCerrar={nav.cerrar} proximamente={!nueva.skins.puedeElegir} />
    </>
  )
}
