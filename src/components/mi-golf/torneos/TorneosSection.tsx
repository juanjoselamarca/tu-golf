// Sección server de Torneos: misma lectura que el Resumen y Rondas (`cargarMiGolf` con `cache`).
import { redirect } from 'next/navigation'
import { loginUrl } from '@/lib/auth/login-url'
import { cargarMiGolf } from '@/lib/data/mi-golf'
import { armarTorneosVM } from '@/lib/mi-golf/view-models'
import { TorneosTab } from './TorneosTab'

export async function TorneosSection() {
  const datos = await cargarMiGolf()
  if (!datos) redirect(loginUrl('/dashboard'))
  return <TorneosTab vm={armarTorneosVM(datos, new Date())} />
}
