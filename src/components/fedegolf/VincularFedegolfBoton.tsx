'use client'
// Vincular (o reconectar) FedeGolf sin salir de la pantalla: abre el mismo formulario del
// Perfil ahí mismo y, al terminar, recarga los datos del server para que el índice y las
// tarjetas recién traídas aparezcan. Antes era un link a /perfil: el jugador vinculaba en
// Mi Golf y terminaba en el Perfil (reporte de Juanjo, 9-dic-2026).
import { useState, useTransition, type CSSProperties, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useFedegolfVincular } from '@/hooks/useFedegolfVincular'
import { FEDEGOLF_SIN_VINCULO, type FedegolfStatus } from '@/lib/data/perfil'
import { FedegolfVincularModal } from './FedegolfVincularModal'

const POR_RECONECTAR: FedegolfStatus = { ...FEDEGOLF_SIN_VINCULO, requiereReconexion: true }

export function VincularFedegolfBoton({ reconectar = false, style, children }: {
  /** La clave guardada dejó de servir: el formulario se titula «Reconectar FedeGolf». */
  reconectar?: boolean
  style: CSSProperties
  children: ReactNode
}) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  // Cerrar y recargar en la misma transición: el formulario sigue en «Trayendo tus tarjetas…»
  // hasta que la pantalla ya trae el índice y las tarjetas (con 4G de cancha el refresh tarda
  // 1-3 s; cerrar antes dejaba ver «Vincula tu cuenta» y el jugador volvía a tocar).
  const [recargando, startTransition] = useTransition()
  const v = useFedegolfVincular({
    onLinked: () => startTransition(() => {
      router.refresh()
      setAbierto(false)
    }),
    onUnlinked: () => router.refresh(),
  })
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} style={{ border: 'none', cursor: 'pointer', font: 'inherit', ...style }}>
        {children}
      </button>
      <FedegolfVincularModal
        open={abierto}
        onClose={() => setAbierto(false)}
        status={reconectar ? POR_RECONECTAR : FEDEGOLF_SIN_VINCULO}
        vincular={v.vincular}
        desvincular={v.desvincular}
        submitting={v.submitting || recargando}
        trayendoTarjetas={v.trayendoTarjetas || recargando}
        unlinking={v.unlinking}
        error={v.error}
        clearError={v.clearError}
      />
    </>
  )
}
