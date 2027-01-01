'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { TorneoNoEncontrado } from '@/components/torneo/TorneoNoEncontrado'
import { ErrorState } from '@/components/ui/ErrorState'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import { SITE_DOMAIN } from '@/lib/site-url'
import { createClient } from '@/lib/supabase'
import { copyToClipboard } from '@/lib/clipboard'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { rutaPanelDelTorneo, TEXTO_VOLVER_AL_PANEL } from '@/golf/torneo/entrada-del-evento'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import {
  cargarHojaSalida,
  fechaHojaSalida,
  handicapHojaSalida,
  lineaCanchaHojaSalida,
  textoHojaSalida,
  type GrupoHojaSalida,
  type TorneoHojaSalida,
} from '@/lib/data/tournaments/hoja-salida'

export default function HojaSalidaPage() {
  const params = useParams()
  const slug = params.slug as string
  const [tournament, setTournament] = useState<TorneoHojaSalida | null>(null)
  const [groups, setGroups] = useState<GrupoHojaSalida[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState(false)
  const [intento, setIntento] = useState(0)
  const [copied, setCopied] = useState(false)
  const { showError } = useToast()

  useEffect(() => {
    cargarHojaSalida(createClient(), slug)
      .then(hoja => {
        setErrorCarga(false)
        if (hoja) {
          setTournament(hoja.tournament)
          setGroups(hoja.groups)
        }
      })
      .catch(err => {
        setErrorCarga(true)
        captureError(err, { context: 'HojaSalida.cargar', meta: { slug } })
      })
      .finally(() => setLoading(false))
  }, [slug, intento])

  const reintentar = () => {
    setLoading(true)
    setIntento(n => n + 1)
  }

  const generateText = () => (tournament ? textoHojaSalida(tournament, groups, SITE_DOMAIN) : '')

  const handleCopy = async () => {
    if (await copyToClipboard(generateText())) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else {
      showError('No se copió', 'Usa «Compartir» para mandar la hoja.')
    }
  }

  const handleShare = async () => {
    const text = generateText()
    if (navigator.share) {
      try { await navigator.share({ title: tournament?.name || 'Hoja de salida', text }) } catch {}
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
    }
  }

  if (loading) return <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><LoadingSkeleton lines={4} /></div>
  if (errorCarga) return <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ErrorState message="No pudimos cargar la hoja de salida. Revisa tu conexión." onRetry={reintentar} /></div>
  if (!tournament) return <TorneoNoEncontrado href="/dashboard" />

  const handlePrint = () => window.print()

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto', padding: '24px 16px 44px' }}>
      {/* Print stylesheet */}
      <style>{`
        @media print {
          nav, footer, [data-no-print] { display: none !important; }
          body { background: white !important; color: black !important; font-family: 'Georgia', serif !important; font-size: 12pt !important; }
          * { color-adjust: exact; -webkit-print-color-adjust: exact; }
          [data-print-header] { display: block !important; text-align: center; margin-bottom: 16pt; padding-bottom: 8pt; border-bottom: 1pt solid #ccc; }
          [data-print-group] { break-inside: avoid; page-break-inside: avoid; margin-bottom: 12pt; border: 1pt solid #ddd !important; border-radius: 0 !important; background: white !important; }
          [data-print-group] span, [data-print-group] div { color: black !important; }
        }
        @media not print {
          [data-print-header] { display: none !important; }
        }
      `}</style>

      {/* Print-only header */}
      <div data-print-header="">
        <h1 style={{ margin: '0 0 4px', fontSize: '18pt', fontWeight: 700 }}>{tournament.name}</h1>
        <p style={{ margin: 0, fontSize: '11pt' }}>
          {lineaCanchaHojaSalida(tournament)}
        </p>
        {tournament.date_start && (
          <p style={{ margin: '4px 0 0', fontSize: '10pt' }}>
            {fechaHojaSalida(tournament.date_start, true)}
          </p>
        )}
      </div>

      <Link href={rutaPanelDelTorneo(slug)} data-no-print="" style={{ color: 'var(--text-2)', fontSize: '14px', textDecoration: 'none', marginBottom: '8px', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>{TEXTO_VOLVER_AL_PANEL}</Link>

      {/* Header */}
      <div style={{ marginBottom: '24px' }} data-no-print="">
        <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', fontWeight: 700, color: 'var(--text)', margin: '0 0 4px' }}>{tournament.name}</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-2)', margin: 0 }}>
          {lineaCanchaHojaSalida(tournament)}
        </p>
        {tournament.date_start && (
          <p style={{ fontSize: '12px', margin: '4px 0 0', color: 'var(--text-3)' }}>
            {fechaHojaSalida(tournament.date_start, false)}
          </p>
        )}
      </div>

      {/* Action buttons: sin nadie en la hoja no hay nada que mandar ni imprimir */}
      {groups.length > 0 && <div style={{ display: 'flex', gap: '8px', marginBottom: '24px' }} data-no-print="">
        <button onClick={handleCopy} style={{
          flex: 1, padding: '12px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', border: 'none',
          background: copied ? 'rgba(34,197,94,0.15)' : 'rgba(196,153,42,0.12)',
          color: copied ? 'var(--status-live-fg)' : 'var(--brand-on-bg)',
        }}>
          {copied ? '✓ Copiado' : 'Copiar texto'}
        </button>
        <button onClick={handlePrint} style={{
          flex: 1, padding: '12px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', border: 'none',
          background: 'rgba(196,153,42,0.12)',
          color: 'var(--brand-on-bg)',
        }}>
          Imprimir
        </button>
        <button onClick={handleShare} style={{
          flex: 1, padding: '12px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', border: 'none',
          background: 'var(--brand)', color: '#070d18',
        }}>
          Compartir
        </button>
      </div>}

      {/* Groups */}
      {groups.map((g, i) => (
        <div key={i} data-print-group="" style={{ background: 'var(--bg-surface)', border: '1px solid rgba(196,153,42,0.12)', borderRadius: '14px', padding: '16px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text)' }}>{g.name}</span>
            {g.tee_time && (
              <span style={{ fontSize: '13px', color: 'var(--brand-on-bg)', fontFamily: 'var(--font-dm-mono, "DM Mono", monospace)' }}>
                {horaDeSalidaEnChile(g.tee_time)}
              </span>
            )}
          </div>
          {g.players.map((p, j) => (
            <div key={j} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: j > 0 ? '1px solid var(--border)' : 'none' }}>
              <span style={{ fontSize: '14px', color: 'var(--text)' }}>{p.name}</span>
              <span style={{ fontSize: '13px', color: 'var(--text-2)', fontFamily: '"DM Mono", monospace' }}>
                {p.handicap != null ? handicapHojaSalida(p.handicap) : '—'}
              </span>
            </div>
          ))}
        </div>
      ))}

      {groups.length === 0 && (
        <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-2)' }}>
          Todavía no hay inscritos. Agrégalos en el panel del torneo y vuelve a la hoja de salida.
        </div>
      )}
    </div>
  )
}
