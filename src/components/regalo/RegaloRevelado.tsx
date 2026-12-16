'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { trackEvent } from '@/lib/analytics'
import { EVENTO_REGALO_ABIERTO, EVENTO_REGALO_ACEPTADO, type Regalo } from '@/lib/regalos'
import { HOME_LINKS } from '@/components/home/links'
import s from './RegaloRevelado.module.css'

/** Destellos que caen al abrir: posiciones fijas (no aleatorias) para que el render sea el mismo en servidor y cliente. */
const DESTELLOS = Array.from({ length: 30 }, (_, i) => ({
  x: (i * 37 + 11) % 100,
  tam: 3 + ((i * 7) % 5),
  dur: 2.6 + ((i * 13) % 14) / 10,
  ret: ((i * 17) % 12) / 10,
  vaiven: ((i % 2 ? 1 : -1) * (8 + ((i * 5) % 16))),
  estrella: i % 4 === 0,
}))

function registrar(evento: string, clave: string) {
  const supabase = createClient()
  void supabase.auth.getSession().then(({ data }) =>
    trackEvent(supabase, data.session?.user?.id ?? null, evento, { clave }))
}

export function RegaloRevelado({ clave, regalo }: { clave: string; regalo: Regalo }) {
  const [abierto, setAbierto] = useState(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  const { pase } = regalo

  useEffect(() => { if (abierto) titulo.current?.focus() }, [abierto])

  const abrir = () => {
    setAbierto(true)
    registrar(EVENTO_REGALO_ABIERTO, clave)
  }

  if (!abierto) {
    return (
      <div className={s.escena}>
        <div className={s.sobre}>
          <span className={s.sello} aria-hidden="true">G<span className={s.mas}>+</span></span>
          <p className={s.para}>Para {regalo.para}</p>
        </div>
        <button type="button" className={s.boton} onClick={abrir}>Abrir</button>
      </div>
    )
  }

  return (
    <div className={s.escena}>
      <div className={s.destellos} aria-hidden="true">
        {DESTELLOS.map((d, i) => (
          <span
            key={i}
            className={d.estrella ? s.estrella : s.copo}
            style={{
              left: `${d.x}%`, width: d.tam * (d.estrella ? 2 : 1), height: d.tam * (d.estrella ? 2 : 1),
              animationDuration: `${d.dur}s`, animationDelay: `${d.ret}s`,
              ['--vaiven' as string]: `${d.vaiven}px`,
            }}
          />
        ))}
      </div>

      <article className={s.pase} aria-labelledby="pase-titulo">
        <div className={s.frente}>
          <div className={s.cabecera}>
            <span className={s.marca}>Golfers<span className={s.mas}>+</span></span>
            <span className={s.tipo}>{pase.titulo}</span>
          </div>
          <h1 id="pase-titulo" ref={titulo} tabIndex={-1} className={s.nombre}
            style={{ ['--letras' as string]: regalo.para.length }}>{regalo.para}</h1>
          <p className={s.beneficio}>{pase.beneficio}</p>
          <p className={s.detalle}>{pase.detalle}</p>
          <span className={s.brillo} aria-hidden="true" />
        </div>
        <div className={s.corte} aria-hidden="true" />
        <dl className={s.talon}>
          {pase.datos.map((d) => (
            <div key={d.etiqueta} className={s.dato}>
              <dt>{d.etiqueta}</dt>
              <dd>{d.valor}</dd>
            </div>
          ))}
        </dl>
      </article>

      <div className={s.despues}>
        <p className={s.mensaje}>{regalo.mensaje}</p>
        <Link href={HOME_LINKS.miGolf} className={s.boton} onClick={() => registrar(EVENTO_REGALO_ACEPTADO, clave)}>
          Aceptar regalo e ir a Mi Golf
        </Link>
      </div>
    </div>
  )
}
