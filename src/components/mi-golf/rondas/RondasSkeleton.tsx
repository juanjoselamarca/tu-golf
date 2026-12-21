// Mientras carga la pestaña Rondas: la misma silueta (total y récords, filtros, filas por mes), sin animación.
import { Bar } from '../Shimmer'

function Fila() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '12px 0' }}>
      <Bar width="40px" height={40} radius={20} />
      <div style={{ flex: 1 }}><Bar width="70%" height={16} mb={8} /><Bar width="45%" height={14} /></div>
      <Bar width="36px" height={24} />
    </div>
  )
}

export function RondasSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando tus rondas" style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px 48px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        {[0, 1, 2].map((i) => <div key={i}><Bar width="50%" height={24} mb={8} /><Bar width="80%" height={13} /></div>)}
      </div>
      <div style={{ marginTop: 32 }}><Bar width="60%" height={20} mb={24} /></div>
      <Bar width="25%" height={14} mb={4} />
      {[0, 1, 2, 3, 4].map((i) => <Fila key={i} />)}
    </div>
  )
}
