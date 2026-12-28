'use client'

import type { CSSProperties } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { ArrowLeft } from '@/components/icons'
import { seccionesDeRevisar, sePuedeIniciar, type DondeSeArregla, type FilaParaJugar } from '@/lib/data/tournaments/para-jugar'
import { MarcaDeEstado } from './panel-v4/FilaDelPanel'
import { LineaDelInicio } from './panel-v4/PieDeInicio'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  abierto: boolean
  onCerrar: () => void
  /** Las filas de «Para jugar» (`filasParaJugar`); null mientras grupos y tees no se leen: no se afirma nada ni se deja iniciar. */
  filas: FilaParaJugar[] | null
  /** `date_start` (AAAA-MM-DD): la frase del pie, la misma del panel. */
  fecha: string | null
  /** Iniciando o preparando el inicio. */
  ocupado: boolean
  onElegir: (donde: DondeSeArregla) => void
  onIniciar: () => void
  /** La lectura que la lista necesita falló (los tees): se dice y se reintenta, en vez de «Revisando…» para siempre. */
  errorDeLectura?: { texto: string; onReintentar: () => void } | null
}

/**
 * «Revisar» (diseño v4, pantalla 9): las filas del panel repartidas en «Falta N» (cada una con su botón), «Por
 * confirmar» (no impide iniciar) y «Listo» (`seccionesDeRevisar`). El botón queda gris mientras algo falte: la misma
 * regla que la ruta de inicio. Su toque ES la confirmación.
 */
export function RevisarEIniciarSheet({ abierto, onCerrar, filas, fecha, ocupado, onElegir, onIniciar, errorDeLectura = null }: Props) {
  const secciones = filas ? seccionesDeRevisar(filas) : null
  const habilitado = filas != null && sePuedeIniciar(filas) && !ocupado
  return (
    <BottomSheet abierto={abierto} onCerrar={onCerrar} etiqueta="Revisar" pantallaCompleta>
      <header style={{ display: 'grid', gridTemplateColumns: '44px 1fr 44px', alignItems: 'center', minHeight: 56, padding: '0 8px', borderBottom: '1px solid var(--border)', background: 'var(--bg)', flex: 'none' }}>
        <button type="button" onClick={onCerrar} aria-label="Volver" style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer' }}>
          <ArrowLeft style={{ width: 24, height: 24 }} strokeWidth={1.75} />
        </button>
        <h2 style={{ margin: 0, textAlign: 'center', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>Revisar</h2>
      </header>

      <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 24px', width: '100%', maxWidth: 640, margin: '0 auto', boxSizing: 'border-box' }}>
        {secciones == null ? (
          errorDeLectura ? (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 24, color: 'var(--error-fg)', fontSize: FONT_SIZE.small }}>
              <span>{errorDeLectura.texto}</span>
              <button type="button" onClick={errorDeLectura.onReintentar} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: FONT_SIZE.small, cursor: 'pointer' }}>Reintentar</button>
            </div>
          ) : (
            <p style={{ marginTop: 24, color: 'var(--text-2)', fontSize: FONT_SIZE.small }}>Revisando…</p>
          )
        ) : (
          <>
            <Seccion id="revisar-falta" titulo={`Falta ${secciones.falta.length}`} filas={secciones.falta} onElegir={onElegir} />
            <Seccion id="revisar-por-confirmar" titulo="Por confirmar" nota="Se puede iniciar igual" filas={secciones.porConfirmar} onElegir={onElegir} />
            <Seccion id="revisar-listo" titulo="Listo" filas={secciones.listo} onElegir={null} />
          </>
        )}
      </div>

      <footer style={{ flex: 'none', background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', padding: '12px 20px', paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <LineaDelInicio fecha={fecha} />
        <button
          type="button"
          onClick={onIniciar}
          disabled={!habilitado}
          aria-busy={ocupado}
          style={{
            // El mismo ancho que las filas (640 menos los 20 px de cada lado): el botón calza con ellas en cualquier pantalla.
            width: '100%', maxWidth: 600, height: 52, borderRadius: 12, border: 'none', font: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600,
            background: habilitado ? 'var(--brand)' : 'var(--panel-boton-apagado)',
            color: habilitado ? '#1a1d24' : 'var(--text-2)',
            cursor: habilitado ? 'pointer' : 'not-allowed',
          }}
        >
          {ocupado ? 'Iniciando…' : 'Iniciar torneo'}
        </button>
      </footer>
    </BottomSheet>
  )
}

/** Una sección: su título y sus filas. Sin filas no se muestra (un «Falta 0» no dice nada). */
function Seccion({ id, titulo, nota, filas, onElegir }: {
  id: string; titulo: string; nota?: string; filas: FilaParaJugar[]; onElegir: ((d: DondeSeArregla) => void) | null
}) {
  if (filas.length === 0) return null
  return (
    <section aria-labelledby={id} data-testid={id} style={{ marginTop: 24 }}>
      <h3 id={id} style={{ margin: '0 0 4px', fontSize: FONT_SIZE.body, fontWeight: 700, color: 'var(--text)' }}>
        {titulo}
        {nota && <span style={{ marginLeft: 8, fontSize: FONT_SIZE.small, fontWeight: 400, color: 'var(--text-2)' }}>{nota}</span>}
      </h3>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {filas.map((f) => <FilaDeRevisar key={f.clave} fila={f} onElegir={onElegir} />)}
      </ul>
    </section>
  )
}

/** Lo que lee un lector de pantalla antes del título (el círculo es solo forma). */
const ESTADO_LEIDO = { listo: 'Listo', falta: 'Falta', por_confirmar: 'Por confirmar', todavia_no: 'Todavía no' } as const

function FilaDeRevisar({ fila, onElegir }: { fila: FilaParaJugar; onElegir: ((d: DondeSeArregla) => void) | null }) {
  // Sin dónde arreglarlo (un motivo que no es de ninguna pestaña) no se ofrece un botón que no lleva a nada.
  const donde = fila.donde
  const conBoton = onElegir != null && donde != null
  return (
    <li data-estado={fila.estado} data-testid={`revisar-${fila.clave}`} style={{ ...FILA, gridTemplateColumns: conBoton ? '28px minmax(0, 1fr) auto' : '28px minmax(0, 1fr)' }}>
      <MarcaDeEstado estado={fila.estado} pendientes={fila.pendientes} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: FONT_SIZE.body, color: 'var(--text)' }}>
          <span className="sr-only">{ESTADO_LEIDO[fila.estado]}: </span>
          {fila.titulo}
        </span>
        {/* Entero (en el panel se corta a una línea). En rojo solo lo que impide iniciar: lo de «Por confirmar» no alarma. */}
        <span style={{ display: 'block', marginTop: 2, fontSize: FONT_SIZE.small, lineHeight: 1.35, color: fila.bloquea ? 'var(--error-fg)' : 'var(--text-2)', fontWeight: fila.bloquea ? 600 : 400 }}>
          {fila.detalle}
        </span>
      </span>
      {conBoton && (
        <button
          type="button"
          onClick={() => onElegir(donde)}
          aria-label={`Elegir: ${fila.titulo}`}
          style={{ minHeight: 44, padding: '0 18px', borderRadius: 12, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', font: 'inherit', fontWeight: 600, fontSize: FONT_SIZE.body, cursor: 'pointer' }}
        >
          Elegir
        </button>
      )}
    </li>
  )
}

const FILA: CSSProperties = {
  display: 'grid', columnGap: 14, alignItems: 'center', minHeight: 64, padding: '10px 0',
  boxSizing: 'border-box', borderBottom: '1px solid var(--border)',
}
