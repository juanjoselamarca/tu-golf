'use client'

// La copa por equipos del último paso: la pantalla en vivo de la app, a 390 px y achicada al teléfono. Los matches se
// abren como en la app y, cuando uno decide la copa, sale la celebración dentro del teléfono (no en toda la página).
import { useEffect, useRef, useState } from 'react'
import CopaRyder from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import { TorneoHeader } from '@/components/torneo/TorneoHeader'
import { DestinoDelPortal } from '@/components/ui/Portal'
import { HOME } from '@/content/home'
import { copaDeLaPortada, type FaseDeLaCopa } from '../demo/copa'
import { useFilaALaVista } from '../demo/useFilaALaVista'

const ANCHO_DEL_TELEFONO = 390
const SIN_FECHA = { status: 'in_progress', date_start: null }

export default function CopaEnElTelefono({ fase, vez }: { fase: FaseDeLaCopa; vez: number }) {
  const [pantalla, setPantalla] = useState<HTMLDivElement | null>(null)
  const [medida, setMedida] = useState<{ zoom: number; height: number } | null>(null)
  const rueda = useRef<HTMLDivElement>(null)
  const alAbrir = useFilaALaVista(rueda, 'li')
  useEffect(() => {
    const telefono = pantalla?.parentElement
    if (!telefono) return
    const medir = () => {
      if (!telefono.clientWidth) return
      const zoom = telefono.clientWidth / ANCHO_DEL_TELEFONO
      // El alto también es el del teléfono: el aviso y la celebración quedan siempre a la vista.
      setMedida({ zoom, height: telefono.clientHeight / zoom })
    }
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const ojo = new ResizeObserver(medir)
    ojo.observe(telefono)
    return () => ojo.disconnect()
  }, [pantalla])
  return (
    <div ref={setPantalla} className="copa-tel" style={medida ?? { visibility: 'hidden' }}>
      <DestinoDelPortal.Provider value={pantalla}>
        <div ref={rueda} className="tel-rueda" onClick={alAbrir}>
          <TorneoHeader name={HOME.demo.torneo} format="match_play" modo="gross" torneo={SIN_FECHA} courseName={HOME.demo.club} holeCount={9} />
          {/* Cada vuelta es una copa nueva: la celebración sale solo cuando la decide una actualización. */}
          <CopaRyder key={vez} copa={copaDeLaPortada(fase, HOME.torneos.equipos)} enVivo />
        </div>
      </DestinoDelPortal.Provider>
    </div>
  )
}
