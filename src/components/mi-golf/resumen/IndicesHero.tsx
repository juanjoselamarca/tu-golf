// Hero del Resumen: los dos índices lado a lado (Golfers+ y FedeGolf, cada uno con su logo y
// su «Actualizado …»), y debajo la categoría con su banda. Sin vínculo FedeGolf, el Golfers+
// va solo (decisión de Juanjo, 9-dic-2026).
import type { CategoriaVM, IndiceFedegolfVM, IndiceGolfersVM } from '@/lib/mi-golf/view-models'
import { bandaDeCategoria } from '@/lib/mi-golf/resumen-presentacion'
import { VincularFedegolfBoton } from '@/components/fedegolf/VincularFedegolfBoton'
import { LinkIcon } from '@/components/icons'
import { AvisoCorto, ENLACE, SECUNDARIO, TEXTO_NO_CARGO } from './piezas'
import { LOGO_GOLFERS } from '@/lib/constants'
import { LOGO_FEDEGOLF } from '@/lib/fedegolf/marca'
import { TEXTO_SIN_INDICE_VIGENTE } from '@/lib/fedegolf/estado-vinculo'

interface ColumnaProps {
  logo: string
  marca: string
  numero: string | null
  /** Bajo el número: «Actualizado …», o por qué no hay número. */
  nota: string | null
  /** La nota es un problema (no cargó, sin índice vigente): va con su ícono estándar (`AvisoCorto`). */
  problema?: boolean
  /** Lo que el jugador tiene que hacer para que el número vuelva: reconectar FedeGolf, ahí mismo. */
  accion?: { texto: string }
  separada?: boolean
}

function Columna({ logo, marca, numero, nota, problema, accion, separada }: ColumnaProps) {
  return (
    <div style={separada ? { paddingLeft: 16, borderLeft: '1px solid var(--surface-border-strong)' } : undefined}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 22, fontSize: 14, lineHeight: '22px', fontWeight: 600, color: 'var(--text-2)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" width={22} height={22} style={{ display: 'block', flex: 'none', borderRadius: 5 }} />
        {marca}
      </div>
      {numero != null ? (
        <div className="num" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1, marginTop: 10, color: 'var(--text)' }}>{numero}</div>
      ) : null}
      {nota && problema && <div style={{ marginTop: 10 }}><AvisoCorto texto={nota} /></div>}
      {nota && !problema && <span style={{ display: 'block', fontSize: 13, color: 'var(--text-2)', marginTop: numero != null ? 6 : 10 }}>{nota}</span>}
      {accion && (
        <VincularFedegolfBoton reconectar style={{ ...ENLACE, gap: 6, marginTop: numero != null || nota ? 0 : 4 }}>
          <LinkIcon aria-hidden size={16} strokeWidth={1.75} style={{ flex: 'none' }} />
          {accion.texto}
        </VincularFedegolfBoton>
      )}
    </div>
  )
}

function columnaGolfers(g: IndiceGolfersVM): ColumnaProps {
  const base = { logo: LOGO_GOLFERS, marca: 'Golfers+' }
  if (g.estado === 'error') return { ...base, numero: null, nota: TEXTO_NO_CARGO, problema: true }
  if (g.indice.estado === 'sin-indice') return { ...base, numero: null, nota: 'Aún sin índice: se calcula con tus rondas' }
  return { ...base, numero: g.indice.texto, nota: g.actualizado }
}

function columnaFedegolf(f: Exclude<IndiceFedegolfVM, { estado: 'no_vinculado' }>): ColumnaProps {
  const base = { logo: LOGO_FEDEGOLF, marca: 'FedeGolf', separada: true }
  if (f.estado === 'error') return { ...base, numero: null, nota: TEXTO_NO_CARGO, problema: true }
  // Sin reconectar el número no se actualiza: el arreglo va a un toque, no en una nota.
  const accion = f.vinculo === 'requiere_reconexion' ? { texto: 'Reconectar' } : undefined
  if (f.indice.estado === 'sin-indice') return { ...base, numero: null, nota: accion ? null : TEXTO_SIN_INDICE_VIGENTE, problema: true, accion }
  return { ...base, numero: f.indice.texto, nota: f.actualizado, accion }
}

function Categoria({ categoria }: { categoria: CategoriaVM }) {
  if (categoria.estado !== 'ok') return null
  const b = bandaDeCategoria(categoria.nivel)
  const linea = categoria.rotuloFuente ? `${b.golpes}, ${categoria.rotuloFuente}` : b.golpes
  return (
    <div style={{ marginTop: 24 }}>
      <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{categoria.nivel.nombre}</b>
      <span style={{ ...SECUNDARIO, display: 'block', marginTop: 2 }}>{linea}</span>
      <div
        role="img"
        aria-label={`Avance en la categoría ${categoria.nivel.nombre}: ${b.golpes}`}
        style={{ height: 6, borderRadius: 3, marginTop: 16, position: 'relative', background: 'var(--surface-border-strong)' }}
      >
        <i style={{ position: 'absolute', inset: 0, right: 'auto', width: `${Math.round(b.relleno * 100)}%`, borderRadius: 3, background: 'var(--brand-on-bg)' }} />
      </div>
      {(b.izquierda || b.derecha) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 13, color: 'var(--text-2)' }}>
          <span>{b.izquierda}</span>
          <span>{b.derecha}</span>
        </div>
      )}
    </div>
  )
}

export function IndicesHero({ golfers, fedegolf, categoria }: {
  golfers: IndiceGolfersVM
  fedegolf: IndiceFedegolfVM
  categoria: CategoriaVM
}) {
  const conFedegolf = fedegolf.estado !== 'no_vinculado'
  return (
    <section aria-label="Tus índices" style={{ paddingTop: 24 }}>
      <div style={{ display: 'grid', gridTemplateColumns: conFedegolf ? '1fr 1fr' : '1fr' }}>
        <Columna {...columnaGolfers(golfers)} />
        {conFedegolf && <Columna {...columnaFedegolf(fedegolf)} />}
      </div>
      <Categoria categoria={categoria} />
    </section>
  )
}
