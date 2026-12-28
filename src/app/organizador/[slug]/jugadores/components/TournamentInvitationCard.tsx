'use client'

import { useCallback, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { copyToClipboard } from '@/lib/clipboard'
import { SITE_URL } from '@/lib/site-url'
import { buildInvitacionAlTorneoShare } from '@/golf/share/payload'
import { shareableText } from '@/golf/share/whatsapp'
import { IconoWhatsApp } from '@/components/icons/IconoWhatsApp'
import { torneoVisiblePublicamente } from '@/golf/tournament-status'
import { TOCA_ABRIR_INSCRIPCIONES } from '@/golf/torneo/entrada-del-evento'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  slug: string
  codigo: string
  tournamentName?: string
  /** En borrador el link, el QR y el código todavía no inscriben a nadie (LB-13): no se ofrecen hasta abrir inscripciones. */
  status: string
  /**
   * «Torneo dos formatos» con los dos torneos públicos: WhatsApp y el link principal comparten la PORTADA
   * (/evento/[slug]), que lleva a los dos torneos. El QR sigue inscribiendo directo en este torneo.
   */
  portada?: { slug: string; nombre: string } | null
  /**
   * Torneo de un evento de dos formatos: inscribe el comité (`inscribeElComite`) y /unirse lo rechaza. Sin QR, sin código
   * y sin link de inscripción: solo se comparte la portada para seguirlo en vivo (o se avisa que aún no se puede).
   */
  inscribeElComite?: boolean
}

const estiloTarjeta = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border-md)',
  borderRadius: '16px',
  boxShadow: 'var(--shadow-card)',
  padding: '24px 28px',
  marginBottom: '24px',
  textAlign: 'center',
} as const

const estiloEyebrow = { fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)', marginBottom: '16px' } as const

/** Sin link todavía (borrador, o evento sin portada): no hay nada que tocar, así que no es tarjeta, es una sección. */
const estiloSeccion = { borderTop: '1px solid var(--border-md)', padding: '16px 0 0', marginBottom: '24px' } as const
const estiloTituloSeccion = { margin: '0 0 8px', fontSize: FONT_SIZE.h2, fontWeight: 600, lineHeight: 1.3, color: 'var(--text)' } as const
const estiloTextoSeccion = { margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text)', lineHeight: 1.45 } as const
const estiloNotaSeccion = { margin: '4px 0 0', fontSize: FONT_SIZE.caption, color: 'var(--text-2)', lineHeight: 1.45 } as const

/** Tarjeta de invitación: QR + copiar link de unirse + código del torneo.
 *  El QR codifica la URL de inscripción para que el organizador lo imprima
 *  o lo proyecte en el club y los jugadores escaneen con el celular. */
export function TournamentInvitationCard({ slug, codigo, tournamentName, status, portada = null, inscribeElComite = false }: Props) {
  const [codeCopied, setCodeCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [joinCopied, setJoinCopied] = useState(false)
  const qrRef = useRef<HTMLDivElement>(null)

  // El QR inscribe siempre en ESTE torneo; WhatsApp y el link principal, la invitación canónica (portada o inscripción).
  const joinUrl = `${SITE_URL}/torneo/${slug}/unirse`
  const invitacion = buildInvitacionAlTorneoShare({ tournamentName: tournamentName ?? 'de golf', slug, portada })
  const linkPrincipal = invitacion.url
  const textoWhatsApp = shareableText(invitacion)

  const handleDownloadQR = useCallback(() => {
    const svgEl = qrRef.current?.querySelector('svg')
    if (!svgEl) return

    const svgData = new XMLSerializer().serializeToString(svgEl)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const img = new Image()
    img.onload = () => {
      // QR 200px + padding 40px each side + text below
      const pad = 40
      const textHeight = tournamentName ? 50 : 20
      canvas.width = 200 + pad * 2
      canvas.height = 200 + pad * 2 + textHeight

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, pad, pad, 200, 200)

      if (tournamentName) {
        ctx.fillStyle = '#1a1a2e'
        ctx.font = 'bold 14px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(tournamentName, canvas.width / 2, 200 + pad + 24)
        ctx.font = '11px sans-serif'
        ctx.fillStyle = '#666666'
        ctx.fillText(`Código: ${codigo}`, canvas.width / 2, 200 + pad + 42)
      }

      const link = document.createElement('a')
      link.download = `qr-torneo-${slug}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
    }
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`
  }, [slug, codigo, tournamentName])

  if (!torneoVisiblePublicamente(status)) {
    return (
      <section style={estiloSeccion} data-testid="invitacion-borrador">
        <h2 style={estiloTituloSeccion}>Invitar jugadores</h2>
        <p style={estiloTextoSeccion}>El link y el QR se activan al abrir inscripciones.</p>
        <p style={estiloNotaSeccion}>
          Mientras sea borrador, quien abra el link ve que todavía no abres el torneo. {TOCA_ABRIR_INSCRIPCIONES}
        </p>
      </section>
    )
  }

  if (inscribeElComite && !portada) {
    return (
      <section style={estiloSeccion} data-testid="invitacion-comite-sin-portada">
        <h2 style={estiloTituloSeccion}>Compartir el evento</h2>
        <p style={estiloTextoSeccion}>El link del evento se activa con los dos torneos abiertos.</p>
        <p style={estiloNotaSeccion}>En este torneo inscribes tú a los jugadores desde la lista.</p>
      </section>
    )
  }

  return (
    <div style={estiloTarjeta} data-testid={inscribeElComite ? 'invitacion-comite' : undefined}>
      <div style={estiloEyebrow}>{inscribeElComite ? 'Compartir el evento' : 'Invitar jugadores'}</div>

      {/* En un evento inscribe el comité: sin QR ni código de inscripción (el servidor rechaza unirse por su cuenta). */}
      {!inscribeElComite && (<>
      {/* QR Code */}
      <div
        ref={qrRef}
        style={{
          display: 'inline-block',
          background: 'var(--bg-surface)',
          padding: '16px',
          borderRadius: '12px',
          marginBottom: '12px',
        }}
      >
        <QRCodeSVG
          value={joinUrl}
          size={180}
          level="M"
          bgColor="#ffffff"
          fgColor="#1a1a2e"
        />
      </div>

      {tournamentName && (
        <div style={{ fontSize: FONT_SIZE.small, fontWeight: 600, color: 'var(--text)', marginBottom: '4px' }}>
          {tournamentName}
        </div>
      )}

      <div style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginBottom: '14px' }}>
        Escanea para inscribirte
      </div>

      {/* Download QR button */}
      <button
        type="button"
        onClick={handleDownloadQR}
        style={{
          background: 'none',
          border: '1px solid var(--border-md)',
          color: 'var(--text-2)',
          padding: '6px 16px',
          minHeight: '44px',
          borderRadius: '8px',
          fontSize: FONT_SIZE.caption,
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 200ms',
          marginBottom: '14px',
        }}
      >
        Descargar QR
      </button>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: '14px', marginTop: '2px' }} />
      </>)}

      {/* WhatsApp share - primary CTA */}
      <a
        href={`https://wa.me/?text=${encodeURIComponent(textoWhatsApp)}`}
        data-testid="invitacion-whatsapp"
        target="_blank"
        rel="noopener noreferrer"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          background: '#25D366',
          border: '1px solid #25D366',
          // Texto oscuro: blanco sobre el verde WhatsApp da 1.98:1 (ilegible al sol); este ≈ 8:1.
          color: '#062b14',
          padding: '12px 28px',
          borderRadius: '10px',
          fontSize: FONT_SIZE.body,
          fontWeight: 700,
          cursor: 'pointer',
          transition: 'all 200ms',
          textDecoration: 'none',
          marginBottom: '10px',
          minHeight: '44px',
        }}
      >
        <IconoWhatsApp />
        Compartir por WhatsApp
      </a>

      {/* Copy link button - secondary action */}
      <button
        type="button"
        onClick={async () => {
          if (await copyToClipboard(linkPrincipal)) {
            setLinkCopied(true)
            setTimeout(() => setLinkCopied(false), 2500)
          }
        }}
        style={{
          background: linkCopied ? 'rgba(34,197,94,0.15)' : 'rgba(196,153,42,0.08)',
          border: linkCopied ? '1px solid rgba(34,197,94,0.4)' : '1px solid rgba(196,153,42,0.2)',
          color: linkCopied ? 'var(--status-live-fg)' : 'var(--brand-on-bg)',
          padding: '12px 28px',
          borderRadius: '10px',
          fontSize: FONT_SIZE.body,
          fontWeight: 700,
          cursor: 'pointer',
          transition: 'all 200ms',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '14px',
        }}
      >
        {linkCopied ? '¡Link copiado!' : portada ? 'Copiar link de la portada' : 'Copiar link de invitación'}
      </button>

      {portada && !inscribeElComite && (
        <div style={{ marginBottom: '14px' }}>
          <button
            type="button"
            data-testid="invitacion-copiar-inscripcion"
            onClick={async () => {
              if (await copyToClipboard(joinUrl)) {
                setJoinCopied(true)
                setTimeout(() => setJoinCopied(false), 2500)
              }
            }}
            style={{
              background: 'none',
              border: 'none',
              color: joinCopied ? 'var(--status-live-fg)' : 'var(--text-2)',
              minHeight: '44px',
              padding: '0 12px',
              fontSize: FONT_SIZE.small,
              cursor: 'pointer',
              textDecoration: 'underline',
              textUnderlineOffset: '2px',
            }}
          >
            {joinCopied ? '¡Copiado!' : 'Copiar solo el link de este torneo'}
          </button>
        </div>
      )}

      {/* Code reference - secondary */}
      {!inscribeElComite && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
        <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>Código:</span>
        <span
          style={{
            fontFamily: 'var(--font-dm-mono), monospace',
            fontSize: FONT_SIZE.body,
            fontWeight: 700,
            color: 'var(--brand-on-bg)',
            letterSpacing: '0.1em',
          }}
        >
          {codigo}
        </span>
        <button
          type="button"
          onClick={async () => {
            if (await copyToClipboard(codigo)) {
              setCodeCopied(true)
              setTimeout(() => setCodeCopied(false), 2000)
            }
          }}
          style={{
            background: 'none',
            border: 'none',
            color: codeCopied ? 'var(--status-live-fg)' : 'var(--text-2)',
            padding: '0 12px',
            minHeight: '44px',
            minWidth: '44px',
            fontSize: FONT_SIZE.caption,
            cursor: 'pointer',
            textDecoration: 'underline',
            textUnderlineOffset: '2px',
          }}
        >
          {codeCopied ? '¡Copiado!' : 'Copiar'}
        </button>
      </div>}
    </div>
  )
}
