'use client'

import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { ValorDeLaTimba } from '../../hooks/useValorDeLaTimba'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { SUBTITULO_TIMBA } from '../timba/catalogo'
import { ElegirJuegoTimba } from '../timba/ElegirJuegoTimba'
import { VistaDelJuego } from './VistaDelJuego'

export function VistaTimba({ nueva, nav, valorTimba }: { nueva: NuevaRonda; nav: Navegacion; valorTimba: ValorDeLaTimba }) {
  const { timba } = nueva
  const hojaDelValor = {
    titulo: nav.hoja === 'valor-del-juego' ? valorTimba.titulo : null,
    abrir: (titulo: string) => { valorTimba.elegir(titulo); nav.abrirHoja('valor-del-juego') },
    cerrar: nav.cerrar,
  }
  return (
    <VistaDelJuego nueva={nueva} nav={nav} juego="timba" subtitulo={SUBTITULO_TIMBA} onElegir={nueva.elegirTimba}>
      {timba.timba && (
        <ElegirJuegoTimba
          compacta timba={timba.timba} onTimba={timba.setTimba} modo={nueva.form.modo} holes={nueva.forma.holes} hojaDelValor={hojaDelValor}
        />
      )}
    </VistaDelJuego>
  )
}
