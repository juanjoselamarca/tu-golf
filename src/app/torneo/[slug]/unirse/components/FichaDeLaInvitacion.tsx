import type { CSSProperties, ReactNode } from 'react'
import { COLOR_MONOGRAMA_SOBRE_BLANCO } from '@/lib/mi-golf/vm-comun'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { FichaDeLaInvitacion as Ficha, FilaDeLaInvitacion } from '../ficha-de-la-invitacion'

/**
 * Invitación pública (pantalla 5 del v4): el logo del club, el nombre del torneo (el h1 de la pantalla), la frase del
 * formato y la tabla de clave y valor. Lo que el modelo no tiene no está en `ficha.filas` (ver `fichaDeLaInvitacion`).
 * `aviso`: el estado que impide inscribirse (cerrada, completo, ya inscrito…), entre la cabeza y la tabla.
 * Al sol: valores a 16 px y peso 600 sobre el fondo de la página; claves en --text-2 (AA en claro y oscuro).
 */
export function FichaDeLaInvitacion({ nombre, ficha, aviso }: { nombre: string; ficha: Ficha; aviso?: ReactNode }) {
  const { club, frase, filas } = ficha
  return (
    <section aria-label="El torneo" data-testid="ficha-invitacion">
      <header style={{ textAlign: 'center', padding: '4px 0 12px' }}>
        {club && (
          <span aria-hidden="true" style={LOGO}>
            {club.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- logo local de 96 px (public/clubes), sin optimizar
              <img src={club.logo} alt="" width={72} height={72} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : (
              <span style={{ fontSize: 24, fontWeight: 700, color: COLOR_MONOGRAMA_SOBRE_BLANCO }}>{club.monograma}</span>
            )}
          </span>
        )}
        <h1 style={TITULO}>{nombre}</h1>
        {frase && <p style={{ margin: '6px 0 0', fontSize: 15, lineHeight: 1.45, color: 'var(--text-2)' }}>{frase}</p>}
      </header>
      {aviso && <div style={{ marginTop: 8 }}>{aviso}</div>}
      <dl style={{ margin: '8px 0 0', padding: 0 }}>
        {filas.map((f, i) => (
          <Fila key={f.clave} fila={f} ultima={i === filas.length - 1} />
        ))}
      </dl>
    </section>
  )
}

function Fila({ fila, ultima }: { fila: FilaDeLaInvitacion; ultima: boolean }) {
  if (fila.tipo === 'cupos') {
    const lleno = Math.min(1, fila.inscritos / fila.maximo)
    return (
      <div style={{ ...FILA, display: 'block', borderBottom: 'none', paddingBottom: 8 }} data-testid="fila-cupos">
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', minHeight: 32 }}>
          <dt style={CLAVE}>Cupos</dt>
          <dd style={{ margin: 0, fontSize: 15, color: 'var(--text-2)' }}>
            <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{fila.inscritos}</span>
            {' '}de {fila.maximo}
          </dd>
        </div>
        <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: 'var(--panel-boton-apagado)', overflow: 'hidden', marginTop: 6 }}>
          <div style={{ width: `${lleno * 100}%`, height: '100%', background: 'var(--brand)', borderRadius: 4 }} />
        </div>
      </div>
    )
  }
  return (
    <div style={ultima ? { ...FILA, borderBottom: 'none' } : FILA}>
      <dt style={CLAVE}>{fila.clave}</dt>
      <dd style={VALOR}>
        {fila.tipo === 'equipos' ? (
          <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 }}>
            <Equipo lado="A" nombre={fila.A} />
            <span className="sr-only"> y </span>
            <Equipo lado="B" nombre={fila.B} />
          </span>
        ) : (
          fila.valor
        )}
      </dd>
    </div>
  )
}

function Equipo({ lado, nombre }: { lado: 'A' | 'B'; nombre: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 3, flex: 'none', background: EQUIPO_DE_COPA[lado].relleno }} />
      <span style={{ overflowWrap: 'anywhere' }}>{nombre}</span>
    </span>
  )
}

const LOGO: CSSProperties = {
  width: 84, height: 84, margin: '0 auto 14px', borderRadius: 12, background: '#ffffff', border: '1px solid var(--border)',
  padding: 4, boxSizing: 'border-box', display: 'grid', placeItems: 'center', overflow: 'hidden',
}

const TITULO: CSSProperties = {
  fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: 30, fontWeight: 700, lineHeight: 1.15,
  color: 'var(--text)', margin: 0, overflowWrap: 'anywhere',
}

const FILA: CSSProperties = {
  display: 'grid', gridTemplateColumns: '116px 1fr', alignItems: 'center', columnGap: 12, minHeight: 60,
  padding: '10px 0', borderBottom: '1px solid var(--border)',
}

const CLAVE: CSSProperties = { margin: 0, fontSize: 15, color: 'var(--text-2)' }

const VALOR: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600, color: 'var(--text)', lineHeight: 1.3, overflowWrap: 'anywhere' }
