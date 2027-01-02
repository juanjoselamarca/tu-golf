'use client'

// La tabla de la demo: en vivo y, al cerrar, la del resultado. Son las dos tablas de la app, con sus tarjetas.
import { useLayoutEffect, useRef, useState } from 'react'
import IndividualLeaderboard from '@/app/torneo/[slug]/en-vivo/formats/IndividualLeaderboard'
import { tarjetaDelEnVivo } from '@/app/torneo/[slug]/en-vivo/formats/tarjeta-en-vivo'
import { TablaDelResultado } from '@/app/ronda-libre/[codigo]/components/TablaDelResultado'
import Scorecard from '@/components/Scorecard'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { movimientoReducido } from '@/hooks/en-vivo/useMovimientoReducido'
import { COLUMNAS, posiciones, tabla, TARJETAS, type Golpes } from './partida'

const CAMBIO_DE_PUESTO_MS = 480
/** Las filas de los jugadores en cualquiera de las dos tablas (no la tarjeta abierta ni las filas de adentro de ella). */
const FILAS = '.lb-individual > table > tbody > tr:not([data-testid]), [data-testid="fila-del-resultado"]'

/** Cada fila se desliza de su puesto anterior al nuevo (FLIP). */
function useCambioDePuesto(ids: string[], cerrada: boolean) {
  const caja = useRef<HTMLDivElement>(null)
  const antes = useRef(new Map<string, number>())
  const orden = ids.join()
  useLayoutEffect(() => {
    const ahora = new Map<string, number>()
    caja.current?.querySelectorAll<HTMLElement>(FILAS).forEach((fila, i) => {
      const id = orden.split(',')[i]
      const y = fila.offsetTop
      const desde = antes.current.get(id)
      ahora.set(id, y)
      if (desde == null || desde === y || movimientoReducido() || !fila.animate) return
      fila.animate([{ transform: `translateY(${desde - y}px)` }, { transform: 'none' }], { duration: CAMBIO_DE_PUESTO_MS, easing: 'cubic-bezier(.3,0,.1,1)' })
    })
    antes.current = ahora
  }, [orden, cerrada])
  return caja
}

export function Tablero({ mios, tigerTermino, cerrada }: { mios: Golpes; tigerTermino: boolean; cerrada: boolean }) {
  const filas = tabla(mios, tigerTermino)
  const puestos = posiciones(filas)
  const caja = useCambioDePuesto(filas.map((f) => f.id), cerrada)
  const [abierta, setAbierta] = useState<string | null>(null)
  return (
    <div ref={caja}>
      {cerrada ? (
        <div className="tel-resultado">
          <TablaDelResultado
            quien="Jugador"
            columnas={COLUMNAS}
            nota={puestos[0] === 'T1' ? 'Empate' : undefined}
            abierta={abierta}
            onAbrir={(id) => setAbierta(abierta === id ? null : id)}
            filas={filas.map((f, i) => ({
              id: f.id, posicion: puestos[i], nombre: f.name, celdas: [f.tarjeta!.hcp, f.gross_total, f.net_total],
              gana: esPrimerLugar(puestos[i]), conTarjeta: true,
            }))}
            renderTarjeta={(id) => {
              const tarjeta = tarjetaDelEnVivo(filas.find((f) => f.id === id)!, TARJETAS)
              return tarjeta && <Scorecard {...tarjeta} rotulos />
            }}
          />
        </div>
      ) : (
        <div className="tel-en-vivo"><IndividualLeaderboard players={filas} format="stroke_play" modo="neto" tarjetas={TARJETAS} /></div>
      )}
    </div>
  )
}
