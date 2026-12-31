'use client'

// Compartir un resultado: con imagen abre la hoja para elegirla; sin imagen (ronda en juego, o nada que mostrar aún)
// manda el link directo, con la hoja del teléfono.
import { useCallback, useState, type ReactNode } from 'react'
import type { ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import type { SharePayload } from '@/golf/share/types'
import type { VarianteDeImagen } from '@/lib/share-card/disposicion'
import { ARCHIVO_DE_IMAGEN } from '@/lib/share-card/generar'
import { ElegirImagen } from './ElegirImagen'
import { ShareSheet } from './ShareSheet'
import { ShareToast } from './ShareToast'
import { useImagenesDelResultado } from './useImagenesDelResultado'
import { useShare } from './useShare'

export interface PedidoDeCompartir {
  payload: SharePayload
  imagen: ImagenDelResultado | null
}

function HojaDelResultado({ imagen, payload, codigo, onClose, onCopied }: {
  imagen: ImagenDelResultado
  payload: SharePayload
  codigo: string
  onClose: () => void
  onCopied: () => void
}) {
  const [elegida, setElegida] = useState<VarianteDeImagen>('tarjeta')
  const generadas = useImagenesDelResultado(imagen, codigo)
  const blob = generadas.imagenes?.[elegida]
  return (
    <ShareSheet
      open
      onClose={onClose}
      onCopied={onCopied}
      preparando={generadas.preparando}
      payload={blob ? { ...payload, image: { blob, filename: ARCHIVO_DE_IMAGEN } } : payload}
      vitrina={<ElegirImagen generadas={generadas} elegida={elegida} onElegir={setElegida} />}
    />
  )
}

/** `hoja` se pinta una vez en la pantalla; `compartir` se llama desde cualquier botón. */
export function useCompartirResultado(codigo: string): {
  compartir: (pedido: PedidoDeCompartir) => Promise<void>
  hoja: ReactNode
} {
  const { share } = useShare()
  // Lo que se comparte queda fijo al abrir: la pantalla sigue actualizándose detrás y rehacerlo cambiaría la imagen.
  const [abierto, setAbierto] = useState<{ payload: SharePayload; imagen: ImagenDelResultado } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const compartir = useCallback(async ({ payload, imagen }: PedidoDeCompartir) => {
    if (imagen) {
      setAbierto({ payload, imagen })
      return
    }
    const r = await share(payload)
    if (r.method === 'clipboard') setAviso(r.ok ? 'Copiado' : 'No pudimos compartir. Intenta de nuevo.')
  }, [share])

  const hoja = (
    <>
      {abierto && (
        <HojaDelResultado
          imagen={abierto.imagen}
          payload={abierto.payload}
          codigo={codigo}
          onClose={() => setAbierto(null)}
          onCopied={() => { setAbierto(null); setAviso('Copiado') }}
        />
      )}
      <ShareToast show={aviso != null} message={aviso ?? undefined} onDismiss={() => setAviso(null)} />
    </>
  )
  return { compartir, hoja }
}
