'use client'

// Las dos imágenes del resultado, lado a lado: se toca la que se quiere mandar. Debajo, la foto propia.
import { useEffect, useRef, useState } from 'react'
import type { VarianteDeImagen } from '@/lib/share-card/disposicion'
import { ALTO, ANCHO } from '@/lib/share-card/estilo'
import type { UseImagenesDelResultado } from './useImagenesDelResultado'

const OPCIONES: readonly { variante: VarianteDeImagen; nombre: string }[] = [
  { variante: 'tarjeta', nombre: 'Resultado' },
  { variante: 'foto', nombre: 'Foto' },
]

const accion = {
  minHeight: '44px', padding: '0 12px', background: 'transparent', border: 'none', cursor: 'pointer',
  color: 'var(--brand-on-bg)', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600,
} as const

export function ElegirImagen({ generadas, elegida, onElegir }: {
  generadas: UseImagenesDelResultado
  elegida: VarianteDeImagen
  onElegir: (v: VarianteDeImagen) => void
}) {
  const { imagenes, preparando, fotoPropia, ponerFoto, quitarFoto, errorDeFoto } = generadas
  const [urls, setUrls] = useState<Record<VarianteDeImagen, string> | null>(null)
  const archivo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!imagenes) { setUrls(null); return }
    const u = { tarjeta: URL.createObjectURL(imagenes.tarjeta), foto: URL.createObjectURL(imagenes.foto) }
    setUrls(u)
    return () => { URL.revokeObjectURL(u.tarjeta); URL.revokeObjectURL(u.foto) }
  }, [imagenes])

  // No se pudieron generar: queda el link, sin un hueco vacío.
  if (!imagenes && !preparando) return null

  return (
    <div style={{ marginBottom: '12px' }}>
      <div role="group" aria-label="Imagen para compartir" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        {OPCIONES.map(({ variante, nombre }) => {
          const activa = elegida === variante
          return (
            <button
              key={variante}
              type="button"
              aria-pressed={activa}
              onClick={() => onElegir(variante)}
              style={{ padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center' }}
            >
              <span
                style={{
                  display: 'block', aspectRatio: `${ANCHO} / ${ALTO}`, overflow: 'hidden', borderRadius: '10px',
                  background: 'var(--surface-soft)',
                  outline: activa ? '3px solid var(--brand)' : '1px solid var(--border-md)', outlineOffset: activa ? '2px' : 0,
                }}
              >
                {urls && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls[variante]} alt="" style={{ display: 'block', width: '100%', height: '100%', opacity: preparando ? 0.5 : 1 }} />
                )}
              </span>
              <span style={{ display: 'block', marginTop: '8px', fontSize: '14px', fontWeight: activa ? 700 : 500, color: activa ? 'var(--text)' : 'var(--text-2)' }}>
                {nombre}
              </span>
            </button>
          )
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
        <button type="button" style={accion} onClick={() => archivo.current?.click()}>{fotoPropia ? 'Cambiar mi foto' : 'Poner mi foto'}</button>
        {fotoPropia && <button type="button" style={{ ...accion, color: 'var(--text-2)' }} onClick={quitarFoto}>Quitarla</button>}
      </div>
      <input
        ref={archivo}
        type="file"
        accept="image/*"
        hidden
        aria-label="Elegir mi foto"
        onChange={e => {
          const elegido = e.target.files?.[0]
          // Vacío, o elegir dos veces la misma foto no avisa.
          e.target.value = ''
          if (elegido) void ponerFoto(elegido)
        }}
      />
      {errorDeFoto && (
        <p role="alert" style={{ margin: '0 0 4px', textAlign: 'center', fontSize: '14px', color: 'var(--text-2)' }}>
          No pudimos abrir esa foto. Prueba con otra.
        </p>
      )}
    </div>
  )
}
