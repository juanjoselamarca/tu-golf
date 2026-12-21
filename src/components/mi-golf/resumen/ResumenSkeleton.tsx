// Mientras carga el Resumen: la misma silueta (índices, gráfico, tarjeta), sin animación.
import { Bar } from '../Shimmer'

export function ResumenSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando tu resumen" style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px 48px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div><Bar width="60%" height={14} mb={12} /><Bar width="50%" height={40} mb={8} /><Bar width="70%" height={13} /></div>
        <div><Bar width="60%" height={14} mb={12} /><Bar width="50%" height={40} mb={8} /><Bar width="70%" height={13} /></div>
      </div>
      <div style={{ marginTop: 24 }}><Bar width="40%" height={16} mb={8} /><Bar width="80%" height={14} mb={16} /><Bar width="100%" height={6} /></div>
      <div style={{ marginTop: 32 }}><Bar width="35%" height={18} mb={12} /><Bar width="100%" height={168} radius={12} /></div>
      <div style={{ marginTop: 32 }}><Bar width="35%" height={18} mb={12} /><Bar width="100%" height={52} radius={12} mb={12} /><Bar width="100%" height={140} radius={16} /></div>
    </div>
  )
}
