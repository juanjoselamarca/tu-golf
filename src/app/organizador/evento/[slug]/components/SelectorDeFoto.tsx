'use client'

import Link from 'next/link'
import { useRef, type ReactNode } from 'react'
import { Check, Upload, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { buttonClassName } from '@/components/ui/button-classes'
import { BandaDelEvento, FONDO_SOBRE_LA_FOTO, FOTO_DE_CANCHA, SOMBRA_DEL_TITULO, TEXTO_2_SOBRE_LA_FOTO } from '@/components/torneo/BandaDelEvento'
import { GALERIA_DE_PORTADA, TEXTO_DE_LO_QUE_SE_SUBE, TIPOS_DE_FOTO_DE_PORTADA } from '@/lib/eventos/galeria-de-portada'
import { rutaPanelDelEvento } from '@/golf/torneo/entrada-del-evento'
import { useFotoDelEvento } from '../hooks/useFotoDelEvento'

function Miniatura({ src, etiqueta, descripcion, elegida, onElegir }: {
  src: string; etiqueta?: string; descripcion: string; elegida: boolean; onElegir: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={elegida}
      aria-label={etiqueta ?? descripcion}
      onClick={onElegir}
      className="relative aspect-square overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
      style={{ background: '#070d18', outline: elegida ? '3px solid var(--brand)' : undefined, outlineOffset: 2 }}
      data-testid="selector-foto-opcion"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- la subida del organizador no tiene dominio fijo */}
      <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      {elegida && (
        <span className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full" style={{ background: 'var(--brand)', color: 'var(--brand-dark)' }}>
          <Check size={16} strokeWidth={3} aria-hidden="true" />
        </span>
      )}
      {etiqueta && (
        // Pastilla sólida (la de los botones sobre la foto): se lee igual sobre cielo claro que sobre pasto oscuro.
        <span className="absolute bottom-1.5 left-1.5 rounded-full px-2 py-0.5 text-left text-[13px] font-semibold text-white" style={{ background: FONDO_SOBRE_LA_FOTO }}>
          {etiqueta}
        </span>
      )}
    </button>
  )
}

/**
 * Selector de la foto del evento (variante B, Juanjo 10-dic): arriba cómo se ve en la portada; abajo subir la tuya, la
 * de cancha y la galería libre (Pexels; nunca fotos oficiales de Augusta ni del PGA). Guardar, quitar, progreso con
 * cancelar y el aviso de una foto demasiado pesada.
 */
export function SelectorDeFoto({ slug, nombre, guardada, propia }: {
  slug: string
  nombre: string
  /** La foto guardada hoy (null = la de cancha). */
  guardada: string | null
  /** La guardada es una que subió el organizador (no de la galería): se ofrece «Quitar tu foto». */
  propia: boolean
}) {
  const f = useFotoDelEvento(slug, guardada)
  const archivo = useRef<HTMLInputElement>(null)
  const tuFoto = f.subida ?? (propia ? guardada : null)
  const subiendo = f.progreso !== null

  let botones: ReactNode
  if (subiendo) {
    botones = (
      <>
        <Button variant="commit" fullWidth disabled>Guardar foto</Button>
        <Button variant="ghost" fullWidth onClick={f.cancelarSubida} data-testid="selector-foto-cancelar-subida">Cancelar subida</Button>
      </>
    )
  } else if (f.cambiada) {
    botones = (
      <>
        <Button variant="commit" fullWidth loading={f.guardando} onClick={() => void f.guardar()} data-testid="selector-foto-guardar">Guardar foto</Button>
        <Link href={rutaPanelDelEvento(slug)} className={buttonClassName({ variant: 'ghost', fullWidth: true })}>Cancelar</Link>
      </>
    )
  } else if (propia && guardada) {
    botones = (
      <>
        <Button variant="nav" fullWidth loading={f.guardando} onClick={() => void f.quitar()} data-testid="selector-foto-quitar">Quitar tu foto</Button>
        <p className="text-center text-[13px]" style={{ color: 'var(--text-2)' }}>Vuelve la foto de cancha.</p>
        <Link href={rutaPanelDelEvento(slug)} className={buttonClassName({ variant: 'ghost', fullWidth: true })} data-testid="selector-foto-volver">Volver al panel</Link>
      </>
    )
  } else {
    botones = (
      <>
        <Button variant="commit" fullWidth disabled>Guardar foto</Button>
        <Link href={rutaPanelDelEvento(slug)} className={buttonClassName({ variant: 'ghost', fullWidth: true })}>Volver al panel</Link>
      </>
    )
  }

  return (
    <main className="mx-auto max-w-[480px] px-4 pb-16 pt-4" style={{ color: 'var(--text)' }}>
      <h1 className="text-[15px] font-semibold">Foto de portada</h1>
      <BandaDelEvento foto={f.elegida} minHeight={0} style={{ marginTop: 8, borderRadius: 16, aspectRatio: '16 / 10' }} testId="selector-foto-vista">
        <p className="m-0 mb-1 text-[13px] font-medium" style={{ color: TEXTO_2_SOBRE_LA_FOTO }}>Así se ve en la portada</p>
        <p className="m-0 text-[28px] font-semibold leading-tight text-white" style={{ fontFamily: "var(--font-playfair, 'Playfair Display', serif)", textShadow: SOMBRA_DEL_TITULO, overflowWrap: 'anywhere' }}>
          {nombre}
        </p>
      </BandaDelEvento>

      <div role="radiogroup" aria-label="Foto de portada" className="mt-4 grid grid-cols-3 gap-2">
        {subiendo ? (
          <div className="relative aspect-square overflow-hidden rounded-xl" style={{ background: '#070d18' }}>
            <div
              role="progressbar"
              aria-label="Subiendo tu foto"
              aria-valuenow={f.progreso ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
              className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[14px] font-semibold text-white"
              data-testid="selector-foto-progreso"
            >
              <span>Subiendo</span>
              <span className="num text-[18px]">{f.progreso} %</span>
            </div>
            <span className="absolute bottom-0 left-0 h-1" style={{ width: `${f.progreso}%`, background: 'var(--brand)' }} />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => archivo.current?.click()}
            className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl text-center text-[14px] font-semibold"
            style={{ border: '1.5px dashed var(--brand-on-bg)', color: 'var(--brand-on-bg)' }}
            data-testid="selector-foto-subir"
          >
            <Upload size={24} aria-hidden="true" />
            Subir la tuya
          </button>
        )}
        <input
          ref={archivo}
          type="file"
          accept={TIPOS_DE_FOTO_DE_PORTADA.join(',')}
          className="hidden"
          data-testid="selector-foto-archivo"
          onChange={(e) => {
            const elegido = e.target.files?.[0]
            e.target.value = ''
            if (elegido) void f.subir(elegido)
          }}
        />
        {tuFoto && <Miniatura src={tuFoto} etiqueta="Tu foto" descripcion="Tu foto" elegida={f.elegida === tuFoto} onElegir={() => f.elegir(tuFoto)} />}
        <Miniatura src={FOTO_DE_CANCHA} etiqueta="De cancha" descripcion="Foto de cancha" elegida={f.elegida === null} onElegir={() => f.elegir(null)} />
        {GALERIA_DE_PORTADA.map((g) => (
          <Miniatura key={g.src} src={g.src} descripcion={g.descripcion} elegida={f.elegida === g.src} onElegir={() => f.elegir(g.src)} />
        ))}
      </div>

      {f.error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl p-3 text-[14px] font-semibold" style={{ background: 'var(--error-bg)', color: 'var(--error-fg)' }} data-testid="selector-foto-error">
          <AlertCircle size={18} aria-hidden="true" className="mt-px shrink-0" />
          <span>{f.error}</span>
        </p>
      )}
      <p className="mt-3 text-[13px]" style={{ color: 'var(--text-2)' }}>{TEXTO_DE_LO_QUE_SE_SUBE} · galería: Pexels</p>
      <div className="mt-4 flex flex-col gap-1">{botones}</div>
    </main>
  )
}
