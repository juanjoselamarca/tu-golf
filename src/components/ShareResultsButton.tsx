'use client'

import { useState } from 'react'
import { SITE_DOMAIN, SITE_URL } from '@/lib/site-url'
import { useShare } from '@/components/share/useShare'
import type { PodiumEntry } from '@/app/torneo/[slug]/types'

interface ShareResultsProps {
  tournamentName: string
  courseName: string
  dateDisplay: string
  parTotal: number
  topPlayers: PodiumEntry[]
  /** El resultado ya en líneas, en vez del podio (la copa match play: ganador, marcador y cada match). */
  lineas?: readonly string[]
}

export default function ShareResultsButton({
  tournamentName,
  courseName,
  dateDisplay,
  parTotal,
  topPlayers,
  lineas,
}: ShareResultsProps) {
  const [copied, setCopied] = useState(false)
  const { share } = useShare()

  const generateText = () => {
    let text = `${tournamentName}\n`
    text += `${courseName} | Par ${parTotal} | ${dateDisplay}\n\n`
    text += `Resultados finales:\n`
    if (lineas) text += lineas.map((l) => `${l}\n`).join('')
    else topPlayers.forEach((p) => {
      // Share text — emoji OK for external platforms
      const medal = p.pos === 1 ? '🏆' : p.pos === 2 ? '🥈' : p.pos === 3 ? '🥉' : `${p.etiqueta}.`
      text += `${medal} ${p.name} — ${p.score}\n`
    })
    text += `\nVer leaderboard completo en ${SITE_DOMAIN}`
    return text
  }

  const handleShare = async () => {
    // Cascada única (native → wa.me → portapapeles) vía el canónico useShare.
    // El link al leaderboard es la propia página (antes el share iba sin link).
    const url = typeof window !== 'undefined' ? window.location.href : SITE_URL
    const res = await share({ title: tournamentName, text: generateText(), url })
    // Solo confirmar "Copiado" si la copia REALMENTE tuvo éxito (no mentir si el
    // portapapeles fue denegado: ok=false con method='clipboard').
    if (res.ok && res.method === 'clipboard') {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    }
  }

  return (
    <button
      onClick={handleShare}
      style={{
        // Variante nav (DESIGN §5): sin relleno. Con el tinte dorado el texto
        // --brand-on-bg bajaba a 4,37:1 en claro.
        background: 'transparent',
        border: '1px solid var(--brand-on-bg)',
        color: copied ? 'var(--status-live-fg)' : 'var(--brand-on-bg)',
        padding: '10px 20px',
        minHeight: '44px', // Objetivo táctil (DESIGN.md): con padding y line-height medía ~43 px.
        borderRadius: '8px',
        fontSize: '14px',
        fontWeight: 600,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        transition: 'all 200ms',
      }}
    >
      {copied ? 'Copiado al portapapeles' : 'Compartir resultados'}
    </button>
  )
}
