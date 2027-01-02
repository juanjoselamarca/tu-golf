'use client'

import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { useVistaDeNuevaRonda } from '../../hooks/useVistaDeNuevaRonda'
import type { Vista } from '../../hooks/navegacion-de-nueva-ronda'
import { colores } from '../estilos'
import { FONT_SIZE } from '@/lib/font-size'

/** Marcador de cada vista: la etapa 4 del plan pone los componentes en su lugar. */
const TITULO: Record<Vista, string> = {
  paso1: 'Nueva ronda',
  cancha: 'Cancha',
  mas: 'Más',
  timba: 'Timba',
  skins: 'Skins',
  paso2: 'Jugadores',
  agregar: 'Agregar jugador',
  ficha: 'Jugador',
}

/**
 * «Nueva ronda» en dos pasos: elige qué vista se dibuja. El formulario es el mismo `useNuevaRonda` de la pantalla
 * clásica y vive en la página, así que cambiar de vista (o de pantalla) no pierde nada de lo elegido.
 */
export function NuevaRondaDosPasos({ nueva }: { nueva: NuevaRonda }) {
  const { vista } = useVistaDeNuevaRonda()

  return (
    <div data-vista={vista} inert={nueva.creando} style={{ background: colores.fondo, flex: '1 0 auto', padding: '20px 16px 0' }}>
      <h1 style={{ maxWidth: 600, margin: '0 auto', fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1, color: colores.texto, fontWeight: 700 }}>
        {TITULO[vista]}
      </h1>
    </div>
  )
}
