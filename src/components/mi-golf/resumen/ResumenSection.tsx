// Sección server del Resumen: lee una vez (`cargarMiGolf`, compartida con Rondas por `cache`)
// y arma el view-model. Sin sesión, a /login.
import { redirect } from 'next/navigation'
import { loginUrl } from '@/lib/auth/login-url'
import { cargarMiGolf } from '@/lib/data/mi-golf'
import { armarResumenVM } from '@/lib/mi-golf/view-models'
import { ResumenTab } from './ResumenTab'

export async function ResumenSection() {
  const datos = await cargarMiGolf()
  if (!datos) redirect(loginUrl('/dashboard'))
  return <ResumenTab vm={armarResumenVM(datos, new Date())} />
}
