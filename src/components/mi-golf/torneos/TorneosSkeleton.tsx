// Mientras carga la pestaña Torneos: la misma silueta (Unirme · Organizar, y filas de torneos), sin animación.
import { Bar } from '../Shimmer'

function Fila() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '12px 0' }}>
      <Bar width="40px" height={40} radius={20} />
      <div style={{ flex: 1 }}><Bar width="60%" height={16} mb={8} /><Bar width="75%" height={14} /></div>
      <Bar width="56px" height={16} />
    </div>
  )
}

export function TorneosSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando tus torneos" style={{ maxWidth: 640, margin: '0 auto', padding: '16px 16px 48px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Bar width="100%" height={48} radius={12} /><Bar width="100%" height={48} radius={12} />
      </div>
      <div style={{ marginTop: 32 }}><Bar width="30%" height={18} mb={8} /></div>
      {[0, 1, 2].map((i) => <Fila key={i} />)}
      <div style={{ marginTop: 32 }}><Bar width="35%" height={18} mb={8} /></div>
      {[0, 1].map((i) => <Fila key={i} />)}
    </div>
  )
}
