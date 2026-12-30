'use client'

import { BannerDeJuego } from '../juego/BannerDeJuego'
import { COMO_SE_JUEGA_SKINS, SUBTITULO_SKINS, TITULO_SKINS } from './catalogo'
import { FONT_SIZE } from '@/lib/font-size'

/** Cómo se juega Skins, en cuatro líneas: lo ve todo el mundo, también quien todavía no puede elegirlo. */
export function BannerSkins({ abierto, onCerrar, proximamente }: { abierto: boolean; onCerrar: () => void; proximamente: boolean }) {
  return (
    <BannerDeJuego abierto={abierto} onCerrar={onCerrar} titulo={TITULO_SKINS} subtitulo={SUBTITULO_SKINS} proximamente={proximamente}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {COMO_SE_JUEGA_SKINS.map((linea, i) => (
          <li key={linea} style={{
            fontSize: FONT_SIZE.body, lineHeight: 1.45, padding: '12px 0',
            borderBottom: i < COMO_SE_JUEGA_SKINS.length - 1 ? '1px solid var(--border)' : 'none',
          }}>
            {linea}
          </li>
        ))}
      </ul>
    </BannerDeJuego>
  )
}
