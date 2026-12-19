import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { leerTablaStablefordDeTarjetaPublica } from '@/lib/data/tarjeta-nombre-publico'

// Público y sin sesión: la tabla Stableford propia con que se jugó una tarjeta pública (`/tarjeta/[id]`). anon no lee
// `metadata`; la regla de qué se expone (solo esa clave, solo rondas públicas) vive en la capa de datos.
// Un error de la base no se cachea: si no, la tarjeta quedaría minutos sin poder cargar.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const r = await leerTablaStablefordDeTarjetaPublica(createAdminClient(), id)
  if ('error' in r) {
    return NextResponse.json({ stableford_points: null }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  return NextResponse.json(
    { stableford_points: r.tabla },
    { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' } },
  )
}
