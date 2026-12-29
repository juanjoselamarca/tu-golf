'use client'

// src/app/organizador/nuevo/sections/DesempateSection.tsx
//
// «Si hay empate» (Juanjo 28-dic-2026): por defecto los empatados comparten la posición; el organizador puede pedir que
// se desempate por los últimos hoyos. Lo usan crear y «Editar torneo». Los tramos del texto salen del motor
// (`opcionDeUltimosHoyos`): 9, 6 y 3 en 18 hoyos; 6 y 3 en 9. Match Play no la muestra: tiene su propio desempate.

import type { TournamentConfig } from '@/lib/draft/types'
import { DESEMPATE_ULTIMOS_HOYOS, formatoConOpcionDeDesempate } from '@/golf/torneo/desempate-del-torneo'
import { opcionDeUltimosHoyos } from '@/golf/core/countback'
import type { Desempate } from '@/golf/core/desempate'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import { GrupoDeVariantes, ListaDeVariantes, PreguntaConEjemplo } from '../pasos/VariantesDelFormato'

export const TITULO_SI_HAY_EMPATE = 'Si hay empate'

/** El nombre de cada opción, con los tramos de este torneo. */
export function nombreDelDesempate(desempate: Desempate, holeCount: number): string {
  return desempate === 'empate' ? 'Queda empate' : opcionDeUltimosHoyos(holeCount)
}

export function DesempateSection({ config, applyChange }: { config: TournamentConfig; applyChange: ApplyChangeManual }) {
  if (!formatoConOpcionDeDesempate(config.format)) return null
  const hoyos = config.rounds[0]?.hole_count ?? 18
  const elegida: Desempate = config.desempate === DESEMPATE_ULTIMOS_HOYOS ? DESEMPATE_ULTIMOS_HOYOS : 'empate'
  return (
    <GrupoDeVariantes>
      <PreguntaConEjemplo id="t-desempate-titulo" texto={TITULO_SI_HAY_EMPATE} />
      <ListaDeVariantes<Desempate>
        tituloId="t-desempate-titulo"
        prefijo="t-desempate"
        opciones={(['empate', DESEMPATE_ULTIMOS_HOYOS] as const).map((value) => ({ value, label: nombreDelDesempate(value, hoyos) }))}
        elegida={elegida}
        onElegir={(v) => applyChange({ desempate: v })}
      />
    </GrupoDeVariantes>
  )
}
