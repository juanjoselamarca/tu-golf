'use client'

import { tituloDeGrupoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { esMultiRecorrido, nuevesDeLaRonda, rotuloDelTramo, tocarNueve, tramosDeLaRonda } from '@/golf/ronda-libre/forma-de-la-ronda'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion } from '../pantalla/Seccion'

const HOYOS = 'nueva-ronda-hoyos'
const RECORRIDO = 'nueva-ronda-recorrido'

/** 18 o 9 hoyos. En una cancha de recorridos, qué nueves y en qué orden; en una de 18 con 9 hoyos, cuál de los dos. */
export function HoyosDelPaso1({ nueva }: { nueva: NuevaRonda }) {
  const { form, setup, recorridos } = nueva
  const con18 = form.hoyosElegidos === 18
  const deQueHoyos = (recorrido: string) => tramosDeLaRonda(setup.loops, recorridos, 18).find(t => t.recorrido === recorrido)

  return (
    <Seccion id={HOYOS} titulo="Hoyos">
      <OpcionesEnFila
        tituloId={HOYOS}
        compacta
        opciones={[{ valor: '18', texto: '18 hoyos' }, { valor: '9', texto: '9 hoyos' }]}
        valor={String(form.hoyosElegidos) as '18' | '9'}
        onElegir={v => nueva.elegirHoyos(v === '9' ? 9 : 18)}
      />
      {esMultiRecorrido(setup.loops) ? (
        <>
          {/* Con rótulo propio: en varias canchas los nueves se llaman como los tees (Azul, Blanca, Roja). */}
          <h3 id={RECORRIDO} style={{ ...tituloDeGrupoStyle, marginTop: 4 }}>Recorrido</h3>
          <OpcionesEnFila
            tituloId={RECORRIDO}
            // Con cuatro nueves, dos filas de dos: tres y uno suelto se ve cojo.
            columnas={setup.loops.length % 3 === 0 ? 3 : 2}
            compacta
            opciones={setup.loops.map(({ recorrido }) => {
              const tramo = con18 ? deQueHoyos(recorrido) : undefined
              return {
                valor: recorrido,
                texto: recorrido,
                detalle: tramo && rotuloDelTramo(tramo),
                insignia: tramo && nuevesDeLaRonda(form.hoyosElegidos) > 1 ? `${recorridos.indexOf(recorrido) + 1}°` : undefined,
              }
            })}
            valor={recorridos}
            onElegir={r => setup.setRecorridosElegidos(tocarNueve(recorridos, r, form.hoyosElegidos))}
          />
        </>
      ) : !con18 && (
        <OpcionesEnFila
          tituloId={HOYOS}
          compacta
          opciones={[{ valor: 'front', texto: '1 al 9' }, { valor: 'back', texto: '10 al 18' }]}
          valor={form.mitad}
          onElegir={form.elegirMitad}
        />
      )}
    </Seccion>
  )
}
