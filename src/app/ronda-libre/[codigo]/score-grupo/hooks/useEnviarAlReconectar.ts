'use client'

import { useEffect, useRef } from 'react'
import type { ConexionScorer } from './useRondaGrupoData'

/**
 * Con servidor (al abrir o al reconectar), envía lo que quedó sólo en el teléfono: golpes sin enviar de esta pantalla
 * (`hasUnsaved`) o pendientes de antes de una recarga (`golpesSinSubir`). Corre solo al cambiar la conexión, los
 * pendientes o el fin de la carga; `enviar` se lee al día por ref.
 */
export function useEnviarAlReconectar(input: {
  loading: boolean
  conexion: ConexionScorer
  hasUnsaved: boolean
  golpesSinSubir: boolean
  enviar: () => Promise<unknown>
}) {
  const { loading, conexion, hasUnsaved, golpesSinSubir, enviar } = input
  const enviarRef = useRef(enviar)
  useEffect(() => { enviarRef.current = enviar }, [enviar])
  useEffect(() => {
    if (!loading && conexion === 'ok' && (hasUnsaved || golpesSinSubir)) void enviarRef.current()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo al cambiar la conexión / terminar la carga
  }, [conexion, golpesSinSubir, loading])
}
