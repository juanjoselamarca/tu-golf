'use client'

import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { SUBTITULO_TIMBA } from '../timba/catalogo'
import { ElegirJuegoTimba } from '../timba/ElegirJuegoTimba'
import { VistaDelJuego } from './VistaDelJuego'

export function VistaTimba({ nueva, nav }: { nueva: NuevaRonda; nav: Navegacion }) {
  const { timba } = nueva
  return (
    <VistaDelJuego nueva={nueva} nav={nav} juego="timba" subtitulo={SUBTITULO_TIMBA} onElegir={nueva.elegirTimba}>
      {timba.timba && <ElegirJuegoTimba compacta timba={timba.timba} onTimba={timba.setTimba} modo={nueva.form.modo} holes={nueva.forma.holes} />}
    </VistaDelJuego>
  )
}
