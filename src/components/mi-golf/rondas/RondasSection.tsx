// Sección server de Rondas: misma lectura que el Resumen (`cargarMiGolf` con `cache`).
import { redirect } from 'next/navigation'
import { loginUrl } from '@/lib/auth/login-url'
import { cargarMiGolf } from '@/lib/data/mi-golf'
import { armarRondasVM } from '@/lib/mi-golf/view-models'
import { RondasTab } from './RondasTab'

export async function RondasSection() {
  const datos = await cargarMiGolf()
  if (!datos) redirect(loginUrl('/dashboard'))
  return <RondasTab vm={armarRondasVM(datos, new Date())} />
}
