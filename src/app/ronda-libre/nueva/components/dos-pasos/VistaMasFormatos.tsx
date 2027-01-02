'use client'

import { useState } from 'react'
import { Check, ChevronRight } from '@/components/icons'
import { NOMBRE_PLANTILLA } from '@/golf/formats/personalizado'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { MARCA_PROXIMAMENTE } from '../juego/BannerDeJuego'
import { JUEGOS_EN_MAS, jugadoresDelJuego, nombreDelJuego, type EleccionDeJuego } from '../pantalla/juegos'
import { PLANTILLAS_DEL_CATALOGO } from '../timba/catalogo'
import { CabeceraDeVista } from './CabeceraDeVista'
import { GuiaDelJuego } from './GuiaDelJuego'
import { IconoDeFormato } from './IconoDeFormato'

const esJuego = (e: EleccionDeJuego): e is 'timba' | 'skins' => e === 'timba' || e === 'skins'
/** Primero los juegos, que son por lo que casi todos entran acá. */
const FILAS = [...JUEGOS_EN_MAS.filter(esJuego), ...JUEGOS_EN_MAS.filter(e => !esJuego(e))]

/**
 * El resto de los formatos. Timba y Skins llevan a armar el juego; los demás quedan elegidos y vuelven al paso 1. Un juego
 * que todavía no está abierto se ve «Próximamente» y tocarlo explica cómo se juega.
 */
export function VistaMasFormatos({ nueva, nav }: { nueva: NuevaRonda; nav: Navegacion }) {
  const puede = (e: EleccionDeJuego) => !esJuego(e) || nueva[e].puedeElegir
  // La guía que se abre desde acá es la de un juego cerrado; «adelante» del navegador puede llegar a ella sin un toque.
  const [guia, setGuia] = useState<'timba' | 'skins'>(nueva.timba.puedeElegir ? 'skins' : 'timba')
  const elegido = nueva.juego ?? nueva.form.formato

  const tocar = (e: EleccionDeJuego) => {
    if (!esJuego(e)) { nueva.elegirFormato(e); nav.cerrar(); return }
    if (!puede(e)) { setGuia(e); nav.abrirHoja('como-se-juega'); return }
    if (e === 'timba') nueva.elegirTimba()
    else nueva.elegirSkins()
    nav.abrir(e)
  }

  return (
    <>
      <CabeceraDeVista titulo="Más formatos" onVolver={nav.cerrar} />
      <div>
        {FILAS.map(e => (
          <button
            key={e}
            type="button"
            aria-current={e === elegido || undefined}
            onClick={() => tocar(e)}
            style={{
              appearance: 'none', width: '100%', minHeight: 64, padding: '8px 0', border: 0, borderBottom: '1px solid var(--border)',
              background: 'transparent', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'inherit',
              textAlign: 'left', cursor: 'pointer',
            }}
          >
            <IconoDeFormato juego={e} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: FONT_SIZE.body, fontWeight: 600 }}>{nombreDelJuego(e)}</span>{' '}
              <span style={{ display: 'block', fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }}>
                {!puede(e) ? MARCA_PROXIMAMENTE : e === 'timba' ? JUEGOS_DE_LA_TIMBA : jugadoresDelJuego(e)}
              </span>
            </span>
            {e === elegido && !esJuego(e)
              ? <Check size={20} strokeWidth={2} aria-hidden="true" style={{ flex: 'none', color: 'var(--brand-on-bg)' }} />
              : <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--text-2)' }} />}
          </button>
        ))}
      </div>
      <GuiaDelJuego nueva={nueva} nav={nav} juego={guia} />
    </>
  )
}

const JUEGOS_DE_LA_TIMBA = PLANTILLAS_DEL_CATALOGO.slice(0, 3).map(p => NOMBRE_PLANTILLA[p]).join(', ')
