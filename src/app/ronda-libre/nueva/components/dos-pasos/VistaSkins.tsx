'use client'

import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { ArmarSkins } from '../skins/ArmarSkins'
import { SUBTITULO_SKINS } from '../skins/catalogo'
import { VistaDelJuego } from './VistaDelJuego'

export function VistaSkins({ nueva, nav }: { nueva: NuevaRonda; nav: Navegacion }) {
  const { skins } = nueva
  return (
    <VistaDelJuego nueva={nueva} nav={nav} juego="skins" subtitulo={SUBTITULO_SKINS} onElegir={nueva.elegirSkins}>
      {skins.skins && <ArmarSkins skins={skins.skins} onSkins={skins.setSkins} modo={nueva.form.modo} holes={nueva.forma.holes} />}
    </VistaDelJuego>
  )
}
