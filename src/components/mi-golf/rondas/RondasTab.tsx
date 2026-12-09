// Pestaña Rondas de Mi Golf (mockup v4 `rondas.png`): la ronda en juego, cuántas rondas llevas y tus récords de 18 y
// 9 hoyos (el mejor vs par), y la lista de todas tus rondas por mes con los filtros 18/9. Cada fila lleva a su
// tarjeta; «Ver todas tus rondas» al historial, donde se gestionan (editar, borrar, agregar).
import Link from 'next/link'
import { RUTA_HISTORIAL, RUTA_NUEVA_RONDA } from '@/lib/rutas'
import type { RecordVM, RondasVM } from '@/lib/mi-golf/view-models'
import { textoVsPar } from '@/lib/mi-golf/resumen-presentacion'
import { FranjaEnJuego } from '../resumen/FranjaEnJuego'
import { Reintentar } from '../resumen/Reintentar'
import { BloqueError, BOTON_PRIMARIO, Chevron, ENLACE, SECUNDARIO } from '../resumen/piezas'
import { ListaDeRondas } from './ListaDeRondas'

type ListaOk = Extract<RondasVM['lista'], { estado: 'ok' }>

const CIFRA = { display: 'block', fontSize: 24, fontWeight: 600, lineHeight: 1.1, color: 'var(--text)' } as const
const ROTULO = { display: 'block', fontSize: 13, color: 'var(--text-2)', marginTop: 4 } as const

function Cifra({ valor, rotulo, sub, testId }: { valor: number; rotulo: string; sub?: string | null; testId?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <span className="num" data-testid={testId} style={CIFRA}>{valor}</span>
      <span style={ROTULO}>{rotulo}</span>
      {sub && <span className="num" style={{ ...ROTULO, marginTop: 2 }}>{sub}</span>}
    </div>
  )
}

/** Total y récords. El récord es el mejor vs par (decisión de Juanjo 9-dic): el score, y su vs par debajo. */
function Totales({ lista }: { lista: ListaOk }) {
  const records: [string, RecordVM][] = []
  if (lista.record18) records.push(['Récord 18 hoyos', lista.record18])
  if (lista.record9) records.push(['Récord 9 hoyos', lista.record9])
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${1 + records.length}, 1fr)`, marginTop: 24 }}>
      <Cifra valor={lista.total} rotulo={lista.total === 1 ? 'Ronda' : 'Rondas'} testId="mg-rondas-total" />
      {records.map(([rotulo, r]) => (
        <div key={rotulo} style={{ paddingLeft: 12, borderLeft: '1px solid var(--surface-border-strong)' }}>
          <Cifra valor={r.score} rotulo={rotulo} sub={textoVsPar(r.vsPar)} />
        </div>
      ))}
    </div>
  )
}

function SinRondas() {
  return (
    <div style={{ marginTop: 24 }}>
      <p style={{ ...SECUNDARIO, margin: '0 0 16px' }}>Aún no tienes rondas.</p>
      <Link href={RUTA_NUEVA_RONDA} style={BOTON_PRIMARIO}>Anotar una ronda</Link>
    </div>
  )
}

export function RondasTab({ vm }: { vm: RondasVM }) {
  const { lista } = vm
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px 48px' }}>
      {(lista.estado === 'error' || vm.enJuego.estado === 'error') && <Reintentar />}
      <FranjaEnJuego enJuego={vm.enJuego} />
      {lista.estado === 'error' ? (
        <BloqueError />
      ) : lista.total === 0 ? (
        <SinRondas />
      ) : (
        <>
          <Totales lista={lista} />
          <ListaDeRondas porFiltro={lista.porFiltro} />
          <Link href={RUTA_HISTORIAL} style={{ ...ENLACE, marginTop: 16 }}>
            Ver todas tus rondas
            <Chevron />
          </Link>
        </>
      )}
    </div>
  )
}
