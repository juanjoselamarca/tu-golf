// Sección server de Rondas: misma lectura que el Resumen (`cargarMiGolf` con `cache`).
import { redirect } from 'next/navigation'
import { cargarMiGolf } from '@/lib/data/mi-golf'
import { armarRondasVM } from '@/lib/mi-golf/view-models'
import { RondasTab } from './RondasTab'

export async function RondasSection() {
  const datos = await cargarMiGolf()
  if (!datos) redirect('/login')
  return <RondasTab vm={armarRondasVM(datos, new Date())} />
}
