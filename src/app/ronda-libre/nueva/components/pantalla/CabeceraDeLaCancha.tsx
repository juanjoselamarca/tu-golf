'use client'

import { useRef, useState } from 'react'
import CourseSelector from '@/components/CourseSelector'
import { EscudoDelClub } from '@/components/mi-golf/resumen/piezas'
import { clubOficial, monogramaDelClub, nombreConRecorrido } from '@/golf/courses/club-oficial'
import { logoDelClub } from '@/golf/courses/logos-de-clubes'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { EstadoDeCancha } from '../../hooks/useSetupDeCancha'
import { BotonReintentar } from '../BotonReintentar'
import { avisoQueFalta, avisoQueFrena } from '../estilos'
import { RondasRecientes } from '../RondasRecientes'
import { botonDeTextoStyle } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  cancha: string
  /** Todavía no se sabe con qué cancha abre (la última ronda viene en camino): ni buscador ni tarjeta. */
  cargando: boolean
  setup: EstadoDeCancha
  onElegirCancha: (c: { id: string | null; nombre: string }) => void
  rondasRecientes: RondaReciente[]
  onRepetir: (ronda: RondaReciente) => void
}

/**
 * La cancha, arriba de todo: la tarjeta del club de «Crear torneo» (escudo, nombre oficial FedeGolf, «Cambiar»). Sin
 * cancha, o al tocar «Cambiar», el buscador (con el cursor solo tras «Cambiar») y debajo «Tus últimas rondas».
 */
export function CabeceraDeLaCancha({ cancha, cargando, setup, onElegirCancha, rondasRecientes, onRepetir }: Props) {
  const [buscando, setBuscando] = useState(false)
  const abierto = buscando || !cancha
  const raiz = useRef<HTMLDivElement>(null)

  // Mientras llega la última ronda, el lugar de la tarjeta del club: sin él, el buscador aparecía un instante y la
  // tarjeta lo reemplazaba bajo el dedo de quien ya empezaba a escribir.
  if (cargando) {
    return (
      <div id="nueva-ronda-cancha" role="status" aria-busy="true" aria-label="Cargando la cancha" style={{
        minHeight: 64, borderRadius: 16, border: '1px solid var(--campo, var(--border-md))',
        background: 'var(--input-bg, var(--bg-surface))',
      }} />
    )
  }

  return (
    <div
      id="nueva-ronda-cancha"
      ref={raiz}
      // Con el cursor en el buscador, el teclado tapa media pantalla: el buscador sube bajo la barra de arriba (su alto ya lo
      // descuenta `scroll-padding-top` en globals.css) y los resultados quedan a la vista (reporte del 30-dic).
      onFocus={e => { if (e.target instanceof HTMLInputElement) raiz.current?.scrollIntoView?.({ block: 'start' }) }}
      style={{ display: 'flex', flexDirection: 'column', gap: 10, scrollMarginTop: 8 }}
    >
      {abierto ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }}>¿Dónde juegas?</span>
            {/* Tocó «Cambiar» por error: vuelve a la cancha que tenía, sin buscar. */}
            {cancha && (
              <button type="button" style={botonDeTextoStyle} onClick={() => setBuscando(false)}>Cancelar</button>
            )}
          </div>
          {/* Al tocar «Cambiar», el cursor queda en el buscador: escribir es lo único que falta. Al abrir sin cancha no: en
              el celular el teclado taparía «Tus últimas rondas», que suele ser el toque más corto. */}
          <CourseSelector
            enfocarAlAbrir={buscando}
            // Dentro del selector y antes de sus listas: arriba del buscador lo empujaba bajo el teclado.
            bajoElBuscador={<RondasRecientes rondas={rondasRecientes} onRepetir={r => { onRepetir(r); setBuscando(false) }} />}
            onSelect={course => {
              onElegirCancha({ id: course.id, nombre: course.nombre })
              setBuscando(false)
            }}
          />
        </>
      ) : (
        <TarjetaDelClub nombre={cancha} onCambiar={() => setBuscando(true)} />
      )}

      {cancha && setup.error && (
        // Sin los tees de la cancha no hay HCP ni tee que elegir: la ronda no sigue hasta cargarlos.
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div role="alert" style={{ ...avisoQueFrena, fontWeight: 600 }}>No pudimos cargar los tees.</div>
          <BotonReintentar onReintentar={setup.reintentar} />
        </div>
      )}
      {cancha && setup.details && !setup.details.has_holes && (
        <div role="note" style={avisoQueFalta}>Datos parciales: el scoring puede no ser exacto.</div>
      )}
    </div>
  )
}

function TarjetaDelClub({ nombre, onCambiar }: { nombre: string; onCambiar: () => void }) {
  // Nombre oficial FedeGolf del club (nunca recortado) y su escudo; sin logo cargado, el monograma.
  const club = clubOficial(nombre)
  // «Club (recorrido)», como en todo texto que lee un jugador (`nombreConRecorrido`).
  const titulo = nombreConRecorrido(club.nombre, club.recorrido)
  return (
    <div data-testid="nueva-ronda-club" style={{
      display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '8px 4px 8px 12px', borderRadius: 16,
      border: '1px solid var(--campo, var(--border-md))', background: 'var(--input-bg, var(--bg-surface))',
    }}>
      <EscudoDelClub club={{ logo: logoDelClub(club), monograma: monogramaDelClub(club.nombre) }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>
        {titulo || nombre}
      </span>
      <button type="button" style={botonDeTextoStyle} onClick={onCambiar} aria-label={`Cambiar la cancha (${titulo || nombre})`}>
        Cambiar
      </button>
    </div>
  )
}
