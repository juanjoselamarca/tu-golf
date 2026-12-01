'use client'

// Leaderboard de la copa Ryder (LB-4): marcador Junior vs Senior arriba y los matches abajo.
// Simple y único: el mismo para el espectador, el jugador y el anotador (diseño aprobado por
// Juanjo, lienzo 30-nov). Tocar un match lo abre EN SU LUGAR, con flechas para pasar hoyo a hoyo.
// Todo el cálculo viene del servidor (`armarCopaDelTorneo`); acá solo se pinta.

import { useState } from 'react'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import {
  estadoDelMatch, estadoTrasElHoyo, golpesDelHoyo, indiceInicialDelHoyo, marcadorConNombre, marcadorCorto,
  puntosDeCopa, resultadoDelHoyo, titularDeLaCopa,
} from './copa-texto'

/** Color de cada lado: oro de marca y tinta (contraste AA sobre las dos superficies). */
const COLOR_LADO: Record<LadoDeCopa, string> = { A: 'var(--brand-on-bg)', B: 'var(--text)' }
const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"

export default function CopaRyder({ copa }: { copa: CopaEnVivo }) {
  const [abierto, setAbierto] = useState<string | null>(null)
  if (copa.matches.length === 0) {
    return <p style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-3)', fontFamily: SANS, fontSize: '15px', margin: 0 }}>Aún no hay matches armados.</p>
  }
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontFamily: SANS, color: 'var(--text)' }}>
      <MarcadorDeLaCopa copa={copa} />
      <ul aria-label="Matches" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {copa.matches.map((m) => (
          <li key={m.id}>
            <FilaDelMatch match={m} abierto={abierto === m.id} onToggle={() => setAbierto(abierto === m.id ? null : m.id)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function MarcadorDeLaCopa({ copa }: { copa: CopaEnVivo }) {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  const titular = titularDeLaCopa(copa)
  const hayProyeccion = marcador.enJuego + marcador.porCerrar > 0
  return (
    <div role="group" aria-label="Marcador de la copa" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '14px', padding: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '8px' }}>
        {(['A', 'B'] as const).map((lado, i) => (
          <div key={lado} style={{ gridColumn: i === 0 ? 1 : 3, textAlign: i === 0 ? 'left' : 'right' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, color: COLOR_LADO[lado], textTransform: 'uppercase', letterSpacing: '0.04em' }}>{lados[lado].nombre}</div>
            <div aria-label={`${lados[lado].nombre}: ${puntosDeCopa(marcador.oficial[lado])} puntos`} style={{ fontSize: '44px', lineHeight: 1.05, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: COLOR_LADO[lado] }}>
              {puntosDeCopa(marcador.oficial[lado])}
            </div>
          </div>
        ))}
        <div aria-hidden style={{ gridColumn: 2, gridRow: 1, fontSize: '22px', color: 'var(--text-3)' }}>–</div>
      </div>
      {titular && <p style={{ margin: '10px 0 0', fontSize: '15px', fontWeight: 600 }}>{titular}</p>}
      {hayProyeccion && !marcador.decidida && (
        <p style={{ margin: '4px 0 0', fontSize: '14px', color: 'var(--text-2)' }}>
          Si terminara ahora: {lados.A.nombre} {puntosDeCopa(marcador.proyectado.A)} · {lados.B.nombre} {puntosDeCopa(marcador.proyectado.B)}
        </p>
      )}
    </div>
  )
}

function FilaDelMatch({ match: m, abierto, onToggle }: { match: MatchEnVivo; abierto: boolean; onToggle: () => void }) {
  const marcador = marcadorCorto(m)
  const nombre = (lado: 'a' | 'b') => {
    const j = m[lado]
    return (
      <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, justifyContent: lado === 'a' ? 'flex-start' : 'flex-end' }}>
        {j.lado && lado === 'a' && <Marca lado={j.lado} />}
        <span style={{ fontWeight: m.lider === lado ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.nombre}</span>
        {j.lado && lado === 'b' && <Marca lado={j.lado} />}
      </span>
    )
  }
  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '12px', overflow: 'hidden' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={abierto}
        style={{ all: 'unset', boxSizing: 'border-box', width: '100%', minHeight: '64px', padding: '10px 14px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px', fontFamily: SANS, color: 'var(--text)' }}
      >
        <span style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '16px' }}>
          {nombre('a')}
          {nombre('b')}
        </span>
        <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '14px' }}>
          <span style={{ color: 'var(--text-2)' }}>{estadoDelMatch(m)}</span>
          <span aria-label={marcadorConNombre(m)} style={{ flex: 'none', fontWeight: 700, fontSize: '16px', fontVariantNumeric: 'tabular-nums', color: m.lider ? COLOR_LADO[m[m.lider].lado ?? 'B'] : 'var(--text)' }}>{marcador}</span>
        </span>
      </button>
      {abierto && <HoyoAHoyo match={m} />}
    </div>
  )
}

function Marca({ lado }: { lado: LadoDeCopa }) {
  return <span aria-hidden style={{ flex: 'none', width: '4px', height: '18px', borderRadius: '2px', background: lado === 'A' ? 'var(--brand)' : 'var(--text)' }} />
}

function HoyoAHoyo({ match: m }: { match: MatchEnVivo }) {
  const [i, setI] = useState(() => indiceInicialDelHoyo(m))
  if (m.hoyos.length === 0) {
    return <p style={{ margin: 0, padding: '12px 14px', borderTop: '1px solid var(--border)', color: 'var(--text-2)', fontSize: '14px' }}>Todavía no hay hoyos anotados.</p>
  }
  const idx = Math.min(i, m.hoyos.length - 1)
  const h = m.hoyos[idx]
  const flecha = (dir: -1 | 1) => {
    const destino = idx + dir
    const deshabilitada = destino < 0 || destino >= m.hoyos.length
    return (
      <button
        type="button"
        onClick={() => setI(destino)}
        disabled={deshabilitada}
        aria-label={dir < 0 ? 'Hoyo anterior' : 'Hoyo siguiente'}
        style={{ minWidth: '48px', minHeight: '48px', borderRadius: '10px', border: '1px solid var(--border-md)', background: 'var(--bg)', color: 'var(--text)', fontSize: '22px', cursor: deshabilitada ? 'default' : 'pointer', opacity: deshabilitada ? 0.35 : 1 }}
      >
        {dir < 0 ? '‹' : '›'}
      </button>
    )
  }
  const golpes = (lado: 'a' | 'b') => {
    const recibe = lado === 'a' ? h.recibeA : h.recibeB
    return (
      <div style={{ textAlign: lado === 'a' ? 'left' : 'right' }}>
        <div style={{ fontSize: '14px', color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m[lado].nombre}</div>
        <div style={{ fontSize: '30px', fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{golpesDelHoyo(h, lado)}</div>
        {recibe > 0 && <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>{recibe === 1 ? 'Recibe 1 golpe' : `Recibe ${recibe} golpes`}</div>}
      </div>
    )
  }
  const tras = estadoTrasElHoyo(h, m.a.nombre, m.b.nombre)
  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        {flecha(-1)}
        <div aria-live="polite" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '17px', fontWeight: 700 }}>Hoyo {h.numero}</div>
          <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>Par {h.par}</div>
        </div>
        {flecha(1)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        {golpes('a')}
        {golpes('b')}
      </div>
      <p style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
        {resultadoDelHoyo(h, m.a.nombre, m.b.nombre)}{tras ? ` · ${tras}` : ''}
      </p>
    </div>
  )
}
