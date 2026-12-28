'use client'

// components/HoyosTardiosSheet.tsx
//
// «Hoyos que llegaron tarde» (diseño v26 aprobado, .claude/evidencia/diseno-v26/Revisar.png): lo que anotó un teléfono
// desactivado en una tarjeta, hoyo por hoyo, «Ahora» contra «Llegó». El organizador lo usa o lo descarta, todo junto.
// Datos y estado: hooks/useGolpesTardios.ts. Contenedor: HojaDelScorer (anti doble toque, foco, Escape).

import { useState } from 'react'
import { HojaDelScorer, estiloBotonDeHoja } from '@/components/ronda/HojaDelScorer'
import { textoDeGolpes, type EnvioTardio, type GolpesDeFila, type ResultadoDeResolver } from '@/lib/data/tournaments/golpes-tardios'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  /** El envío vigente: tras resolver con hoyos omitidos, el padre pasa el releído (misma `clave`, solo esos hoyos). */
  envio: EnvioTardio
  /** true mientras este envío se está guardando (el hook lo sabe). */
  resolviendo: boolean
  onResolver: (envio: EnvioTardio, usar: boolean) => Promise<ResultadoDeResolver>
  onCerrar: () => void
}

/** «Pérez 4 · Ross 5»; sin nada anotado en el hoyo, «–». */
function Golpes({ filas, fuerte }: { filas: GolpesDeFila[]; fuerte: boolean }) {
  if (filas.every(f => f.golpes == null)) return <span aria-label="Sin anotar">–</span>
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '4px' }}>
      {filas.map((f, i) => (
        <span key={`${f.nombre}-${i}`} style={{ whiteSpace: 'nowrap' }}>
          {/* Espacios reales (no solo margen): el lector de pantalla y el texto copiado leen «Pérez 4 · Ross 5». */}
          {i > 0 && <>{' '}<span aria-hidden="true">·</span>{' '}</>}
          {f.nombre}{' '}
          <span style={{ fontWeight: fuerte && f.cambia ? 800 : undefined }}>{textoDeGolpes(f.golpes)}</span>
        </span>
      ))}
    </span>
  )
}

const celda = { padding: '14px 8px', textAlign: 'center' as const, fontSize: FONT_SIZE.body, lineHeight: 1.35 }

export function HoyosTardiosSheet({ envio, resolviendo, onResolver, onCerrar }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [pedido, setPedido] = useState<'usar' | 'descartar' | null>(null)

  const resolver = async (usar: boolean) => {
    if (resolviendo) return
    setError(null)
    setAviso(null)
    setPedido(usar ? 'usar' : 'descartar')
    const r = await onResolver(envio, usar)
    setPedido(null)
    // Con hoyos dados sin usar, la hoja queda abierta con ellos para descartarlos.
    if (r.estado === 'ok' && r.aviso) setAviso(r.aviso)
    else if (r.estado === 'ok') onCerrar()
    else setError(r.mensaje)
  }

  const quien = envio.deNombre?.trim() ? `del teléfono de ${envio.deNombre.trim()}` : 'del teléfono del anotador anterior'
  const detalle = [envio.grupoNombre.trim(), quien].filter(Boolean).join(' · ')

  return (
    <HojaDelScorer titulo="Hoyos que llegaron tarde" detalle={detalle} onCerrar={onCerrar} conCerrar fondoTestId="hoyos-tardios-fondo">
      <div style={{ border: '1px solid var(--border)', borderRadius: '16px', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', color: 'var(--text)' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              <th scope="col"><span className="sr-only">Hoyo</span></th>
              <th scope="col" style={{ ...celda, fontSize: FONT_SIZE.small, fontWeight: 600, color: 'var(--text-2)' }}>Ahora</th>
              <th scope="col" style={{ ...celda, fontSize: FONT_SIZE.small, fontWeight: 600, color: 'var(--text-2)' }}>Llegó</th>
            </tr>
          </thead>
          <tbody>
            {envio.hoyos.map((h, i) => (
              <tr key={h.hoyo} style={{ borderTop: i > 0 ? '1px solid var(--border)' : undefined }}>
                <th scope="row" style={{ ...celda, textAlign: 'left', paddingLeft: '16px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  Hoyo {h.hoyo}
                </th>
                <td style={{ ...celda, color: 'var(--text-2)' }}><Golpes filas={h.ahora} fuerte={false} /></td>
                <td style={{ ...celda, fontWeight: 700 }}><Golpes filas={h.llego} fuerte /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!envio.tarjetaEnCurso && (
        <p style={{ margin: '4px 0 0', fontSize: FONT_SIZE.body, lineHeight: 1.45, color: 'var(--text-2)' }}>
          Esta tarjeta ya se cerró: solo puedes descartar lo que llegó.
        </p>
      )}
      {aviso && (
        <p role="status" style={{ margin: '4px 0 0', fontSize: FONT_SIZE.body, lineHeight: 1.45, color: 'var(--text)', fontWeight: 600 }}>
          {aviso}
        </p>
      )}
      {error && (
        <p role="alert" style={{ margin: '4px 0 0', fontSize: FONT_SIZE.body, lineHeight: 1.45, color: 'var(--text)', fontWeight: 600 }}>
          {error}
        </p>
      )}

      <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
        <button
          type="button"
          onClick={() => void resolver(false)}
          disabled={resolviendo}
          aria-busy={pedido === 'descartar'}
          style={{
            ...estiloBotonDeHoja(false), flex: '1 1 0',
            border: '1px solid var(--brand)', color: 'var(--brand-on-bg)', fontWeight: 700,
            opacity: resolviendo && pedido !== 'descartar' ? 0.5 : 1,
          }}
        >
          {pedido === 'descartar' ? 'Descartando…' : 'Descartar'}
        </button>
        {envio.tarjetaEnCurso && (
          <button
            type="button"
            onClick={() => void resolver(true)}
            disabled={resolviendo}
            aria-busy={pedido === 'usar'}
            style={{
              ...estiloBotonDeHoja(true), flex: '1.25 1 0', fontWeight: 700,
              opacity: resolviendo && pedido !== 'usar' ? 0.5 : 1,
            }}
          >
            {pedido === 'usar' ? 'Guardando…' : 'Usar lo que llegó'}
          </button>
        )}
      </div>
    </HojaDelScorer>
  )
}
