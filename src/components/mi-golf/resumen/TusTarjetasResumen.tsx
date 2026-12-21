'use client'

// «Tus tarjetas» del Resumen: control segmentado Última ronda · FedeGolf y el panel elegido.
import FedegolfIndiceModal from '@/components/FedegolfIndiceModal'
import { LOGO_FEDEGOLF } from '@/lib/fedegolf/marca'
import type { IndiceFedegolfVM, PanelFedegolfVM, UltimaRondaVM } from '@/lib/mi-golf/view-models'
import { useTarjetasDelResumen, type PanelDeTarjetas } from '@/hooks/useTarjetasDelResumen'
import { UltimaRondaTarjeta } from './UltimaRondaTarjeta'
import { TarjetasOficiales } from './TarjetasOficiales'
import { H2, SECCION } from './piezas'

const OPCIONES: { valor: PanelDeTarjetas; texto: string; logo?: string }[] = [
  { valor: 'ronda', texto: 'Última ronda' },
  { valor: 'fedegolf', texto: 'FedeGolf', logo: LOGO_FEDEGOLF },
]

export function TusTarjetasResumen({ ultimaRonda, fedegolf, indiceFedegolf }: {
  ultimaRonda: UltimaRondaVM
  fedegolf: PanelFedegolfVM
  /** El índice FedeGolf del hero: el modal de todas las tarjetas lo explica. */
  indiceFedegolf: IndiceFedegolfVM
}) {
  const t = useTarjetasDelResumen(ultimaRonda, fedegolf)
  const indiceOficial = indiceFedegolf.estado === 'ok' && indiceFedegolf.indice.estado === 'con-indice' ? indiceFedegolf.indice.valor : null
  return (
    <section aria-labelledby="mg-tarjetas" style={SECCION}>
      <h2 id="mg-tarjetas" style={{ ...H2, marginBottom: 12 }}>Tus tarjetas</h2>
      <div role="tablist" aria-label="Qué tarjetas ver" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: 4, borderRadius: 12, background: 'var(--surface-soft)' }}>
        {OPCIONES.map((o) => {
          const activa = t.panel === o.valor
          return (
            <button
              key={o.valor}
              type="button"
              role="tab"
              aria-selected={activa}
              onClick={() => t.elegirPanel(o.valor)}
              style={{
                minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 8, cursor: 'pointer',
                fontSize: 16, fontWeight: activa ? 600 : 500, fontFamily: 'inherit',
                color: activa ? 'var(--text)' : 'var(--text-2)',
                background: activa ? 'var(--bg-surface)' : 'transparent',
                // En oscuro la sombra no se ve: el borde marca cuál está elegida.
                border: activa ? '1px solid var(--surface-border-strong)' : '1px solid transparent',
                boxShadow: activa ? '0 1px 2px rgba(26,29,36,.12)' : 'none',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {o.logo && <img src={o.logo} alt="" width={22} height={22} style={{ borderRadius: 4 }} />}
              {o.texto}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" style={{ marginTop: 12 }}>
        {t.panel === 'ronda'
          ? <UltimaRondaTarjeta ronda={ultimaRonda} hoyosAbiertos={t.hoyosAbiertos} alternarHoyos={t.alternarHoyos} />
          : <TarjetasOficiales panel={fedegolf} abrirTodas={t.abrirTodas} />}
      </div>
      <FedegolfIndiceModal isOpen={t.todasAbiertas} onClose={t.cerrarTodas} indiceOficial={indiceOficial} />
    </section>
  )
}
