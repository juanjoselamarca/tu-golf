'use client'

import { useParams, useSearchParams } from 'next/navigation'
import { useScorerPageView } from '@/hooks/ronda/useScorerPageView'
import { useGuardarParaSinSenal } from '@/hooks/useGuardarParaSinSenal'
import { useNoZoom } from '@/hooks/useNoZoom'
import { BrandedLoading } from '@/components/ronda/BrandedLoading'
import { useMotorDeTarjeta } from './hooks/useMotorDeTarjeta'
import { useSalidaDelAnotador } from './hooks/useSalidaDelAnotador'
import { VistaDelScorerDeGrupo } from './components/VistaDelScorerDeGrupo'
import { ScorerDeLaSalida } from './components/salida/ScorerDeLaSalida'

/**
 * Un scorer por ronda: con otro `codigo` se monta de cero (key). Sin la key, refs y estado de la ronda anterior
 * (cargada, eligiendo, golpes, equipos) sobrevivirían al cambio y la carga nueva mezclaría golpes entre rondas.
 */
export default function ScoreGrupoPage() {
  useNoZoom()
  const codigo = useParams().codigo as string
  // `?clasico=1`: el scorer de una tarjeta aunque vaya en la pantalla de su salida (escape y «Ver la tarjeta» de otro teléfono).
  const clasico = useSearchParams().get('clasico') === '1'
  return <ScorerDeGrupo key={`${codigo}:${clasico}`} codigo={codigo} clasico={clasico} />
}

function ScorerDeGrupo({ codigo, clasico }: { codigo: string; clasico: boolean }) {
  useScorerPageView('/score-grupo', codigo)
  // Sin señal tras una recarga (pestaña descartada en la cancha): el scorer abre igual (`public/sw-sin-senal.js`).
  useGuardarParaSinSenal()
  // Los matches de una copa o las parejas de un scramble que este teléfono anota en la misma salida: en una pantalla
  // (`pantalla-de-la-salida`). Cualquier duda: el scorer de siempre.
  const salida = useSalidaDelAnotador(codigo, clasico)
  if (salida.modo === 'resolviendo') return <BrandedLoading message="Preparando scorer" variant="dark" />
  if (salida.modo === 'salida') return <ScorerDeLaSalida tipo={salida.tipo} ancla={codigo} slug={salida.slug} tarjetas={salida.tarjetas} />
  return <ScorerDeUnaTarjeta codigo={codigo} />
}

function ScorerDeUnaTarjeta({ codigo }: { codigo: string }) {
  const motor = useMotorDeTarjeta(codigo)
  return <VistaDelScorerDeGrupo motor={motor} />
}
