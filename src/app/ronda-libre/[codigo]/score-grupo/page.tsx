'use client'

import { useParams } from 'next/navigation'
import { useScorerPageView } from '@/hooks/ronda/useScorerPageView'
import { useGuardarParaSinSenal } from '@/hooks/useGuardarParaSinSenal'
import { useMotorDeTarjeta } from './hooks/useMotorDeTarjeta'
import { VistaDelScorerDeGrupo } from './components/VistaDelScorerDeGrupo'

/**
 * Un scorer por ronda: con otro `codigo` se monta de cero (key). Sin la key, refs y estado de la ronda anterior
 * (cargada, eligiendo, golpes, equipos) sobrevivirían al cambio y la carga nueva mezclaría golpes entre rondas.
 */
export default function ScoreGrupoPage() {
  const codigo = useParams().codigo as string
  return <ScorerDeGrupo key={codigo} codigo={codigo} />
}

function ScorerDeGrupo({ codigo }: { codigo: string }) {
  useScorerPageView('/score-grupo', codigo)
  // Sin señal tras una recarga (pestaña descartada en la cancha): el scorer abre igual (`public/sw-sin-senal.js`).
  useGuardarParaSinSenal()
  const motor = useMotorDeTarjeta(codigo)
  return <VistaDelScorerDeGrupo motor={motor} />
}
