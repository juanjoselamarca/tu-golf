'use client'

// components/TorreDeControl.tsx
//
// Pestaña «En juego» del panel del organizador (diseño v26 EnJuego.png): el marcador de la copa arriba y una tarjeta
// por salida con el estado de su tarjeta más atrasada («Terminada», «Sin partir», «tras 6»; en rojo las alertas «Sin
// anotar · 25 min» y «Sin partir · 40 min») y los hoyos que llegaron tarde. Cada tarjeta de la salida, un bloque: quién
// la juega con su nombre completo (copa: equipo 1 arriba) y cómo va (`QuienJuegaLaTarjeta`), y quién anota. La tarjeta
// en alerta (solo esa, no su vecina de salida que sí anota) trae «Cambiar anotador» y «Anotar» a la vista; las demás,
// un «Cambiar» discreto (el comité puede necesitarlo antes de la alerta). La tarjeta jugada entera sin finalizar dice
// «Falta finalizar» y trae «Finalizar» (el punto cuenta recién al cerrarla). Si la lista dejó de refrescarse, lo dice
// arriba con la hora de los datos. «Ver scoring» y «Hoja de salida» viven en la barra fija del panel
// (TournamentActionsBar), no se repiten acá. Datos y estado: hooks/useTorreDeControl.ts.

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Flag } from '@/components/icons'
import { MarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import { enAlerta, textoDelEstadoDeLaSalida } from '@/golf/torneo/estado-de-la-salida'
import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'
import { admiteCambioDeAnotador, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { CambiarAnotadorSheet } from '../../scoring/components/CambiarAnotadorSheet'
import { useTorreDeControl } from '../hooks/useTorreDeControl'
import type { SalidaDeLaTorre } from '../hooks/salidas-de-la-torre'
import { HoyosTardiosSheet } from './HoyosTardiosSheet'
import { PasoSinContenido } from './PiezasDelPaso'
import { QuienJuegaLaTarjeta } from './QuienJuegaLaTarjeta'
import { botonBase, enEspera, tarjeta, TorreDesactualizada, TorreSinCargar } from './AvisosDeLaTorre'
import { FONT_SIZE } from '@/lib/font-size'

export function TorreDeControl({ slug, tournamentId }: { slug: string; tournamentId: string }) {
  const torre = useTorreDeControl({ slug, tournamentId, activo: true })
  const { lectura, cambio, userId, tardios, envioAbierto } = torre

  // «Anotar»: si el organizador ya anota la tarjeta, a su anotador; si no, la hoja con «Tomar la tarjeta» elegido.
  const anotar = (t: TarjetaDeGrupo) => {
    cambio.abrir(t.grupoId)
    if (userId) cambio.elegir(userId)
  }

  return (
    <div data-testid="torre-de-control" style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
      {lectura.estado === 'cargando' && <Esqueleto />}
      {lectura.estado === 'error' && <TorreSinCargar reintentar={torre.reintentar} reintentando={torre.reintentando} />}
      {lectura.estado === 'listo' && (
        <>
          {lectura.desactualizado && <TorreDesactualizada lectura={lectura} reintentar={torre.reintentar} reintentando={torre.reintentando} />}
          {lectura.copa?.lados && lectura.copa.marcador && (
            <div data-testid="torre-marcador-copa"><MarcadorDeLaCopa copa={lectura.copa} /></div>
          )}
          {lectura.salidas.length === 0 ? (
            <PasoSinContenido>Este torneo no tiene grupos: no hay salidas que seguir.</PasoSinContenido>
          ) : (
            <ul aria-label="Salidas" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {lectura.salidas.map((s) => (
                <TarjetaDeLaSalida
                  key={s.clave}
                  salida={s}
                  userId={userId}
                  onCambiar={(t) => cambio.abrir(t.grupoId)}
                  onAnotar={anotar}
                  onTardios={() => { if (s.tardios.envio) torre.abrirTardios(s.tardios.envio) }}
                />
              ))}
            </ul>
          )}
        </>
      )}
      <CambiarAnotadorSheet cambio={cambio} userId={userId} />
      {envioAbierto && (
        <HoyosTardiosSheet
          envio={envioAbierto}
          resolviendo={tardios.resolviendo === envioAbierto.clave}
          onResolver={tardios.resolver}
          onCerrar={torre.cerrarTardios}
        />
      )}
    </div>
  )
}

function TarjetaDeLaSalida({ salida, userId, onCambiar, onAnotar, onTardios }: {
  salida: SalidaDeLaTorre
  userId: string | null
  onCambiar: (t: TarjetaDeGrupo) => void
  onAnotar: (t: TarjetaDeGrupo) => void
  onTardios: () => void
}) {
  const { estado } = salida
  const enJuego = estado.tipo !== 'terminada'
  const cambiables = enJuego && userId ? salida.tarjetas.filter(admiteCambioDeAnotador) : []
  // Con dos matches en la salida, cada bloque dice de cuál es (el urgente, en rojo).
  const variosMatches = salida.tarjetas.length > 1
  const titulo = `Salida ${salida.numero}`
  return (
    <li
      data-testid="torre-salida"
      data-estado={estado.tipo}
      data-alerta={enAlerta(estado) ? 'true' : undefined}
      aria-label={`${titulo}: ${textoDelEstadoDeLaSalida(estado)}`}
      style={tarjeta}
    >
      <div>
        {/* Con alerta el estado es largo («Sin anotar · 1 h 5 min»): a 390 px baja a su propia línea. */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, rowGap: 4 }}>
          <h3 style={{ margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>
            {titulo}
            {salida.hora && <span style={{ fontWeight: 400, fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}> · {salida.hora}</span>}
          </h3>
          <EstadoDeLaSalidaTexto salida={salida} />
        </div>
      </div>

      {salida.tardios.hoyos > 0 && salida.tardios.envio && (
        <button
          type="button"
          onClick={onTardios}
          data-testid="torre-tardios"
          style={{
            ...botonBase, minHeight: 56, justifyContent: 'flex-start', gap: 12, width: '100%', padding: '0 14px',
            background: 'var(--status-open-bg)', border: '1px solid var(--brand)', color: 'var(--text)', fontWeight: 600, textAlign: 'left',
          }}
        >
          <span
            aria-hidden="true"
            style={{ flexShrink: 0, minWidth: 30, height: 30, borderRadius: 15, background: 'var(--brand)', color: 'var(--brand-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: FONT_SIZE.body, fontWeight: 700, padding: '0 6px' }}
          >
            {salida.tardios.hoyos}
          </span>
          <span style={{ flex: 1 }}>
            <span className="sr-only">{salida.tardios.hoyos} </span>
            {salida.tardios.hoyos === 1 ? 'Hoyo que llegó tarde' : 'Hoyos que llegaron tarde'}
          </span>
          <span aria-hidden="true" style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.h2 }}>›</span>
        </button>
      )}

      {salida.tarjetas.map((t) => {
        const estadoDeLaTarjeta = salida.estadoDeTarjeta[t.grupoId]
        const porFinalizar = estadoDeLaTarjeta?.tipo === 'falta_finalizar'
        const urgente = estadoDeLaTarjeta != null && enAlerta(estadoDeLaTarjeta)
        const cambiable = cambiables.includes(t)
        return (
          <div
            key={t.grupoId}
            data-testid="torre-tarjeta"
            data-alerta={urgente && cambiable ? 'true' : undefined}
            data-falta-finalizar={porFinalizar && cambiable ? 'true' : undefined}
            role="group"
            aria-label={t.nombre}
            style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 10 }}
          >
            <QuienJuegaLaTarjeta nombre={variosMatches ? t.nombre : null} detalle={salida.detalle[t.grupoId]} alerta={urgente} />
            {cambiable && (
              <AccionesDeLaTarjeta tarjeta={t} userId={userId} urgente={urgente} porFinalizar={porFinalizar} onCambiar={onCambiar} onAnotar={onAnotar} />
            )}
          </div>
        )
      })}
    </li>
  )
}

/**
 * Lo que el comité hace con una tarjeta que se puede cambiar: en alerta, «Cambiar anotador» y «Anotar» a la vista;
 * jugada sin finalizar, «Finalizar» (o cambiar a quien la finalice); si no, quién anota y un «Cambiar» discreto.
 */
function AccionesDeLaTarjeta({ tarjeta: t, userId, urgente, porFinalizar, onCambiar, onAnotar }: {
  tarjeta: TarjetaDeGrupo
  userId: string | null
  urgente: boolean
  porFinalizar: boolean
  onCambiar: (t: TarjetaDeGrupo) => void
  onAnotar: (t: TarjetaDeGrupo) => void
}) {
  const anota = textoDeQuienAnota(t, userId)
  const anotaEl = t.anotador?.userId === userId
  const etiquetaCambiar = `Cambiar anotador de ${t.nombre}`
  if (porFinalizar || urgente) {
    return (
      <>
        {anota && <p data-testid="torre-anota" style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)', overflowWrap: 'anywhere' }}>{anota}</p>}
        {porFinalizar && (
          <p style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)', lineHeight: 1.4 }}>
            Ya terminó, pero el resultado cuenta recién al finalizarla.
          </p>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          {porFinalizar ? (
            <>
              <IrALaTarjeta tarjeta={t} anotaEl={anotaEl} accion="Finalizar" onTomar={onAnotar} style={{ flex: 1, background: 'var(--brand)', color: 'var(--brand-dark)' }} />
              <button
                type="button"
                onClick={() => onCambiar(t)}
                aria-label={etiquetaCambiar}
                style={{ ...botonBase, background: 'transparent', border: 'none', color: 'var(--brand-on-bg)', padding: '0 12px' }}
              >
                Cambiar
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onCambiar(t)}
                aria-label={etiquetaCambiar}
                style={{ ...botonBase, flex: 1, background: 'transparent', color: 'var(--brand-on-bg)', border: '1.5px solid var(--brand-on-bg)' }}
              >
                Cambiar anotador
              </button>
              <IrALaTarjeta tarjeta={t} anotaEl={anotaEl} accion="Anotar" onTomar={onAnotar} style={{ background: 'transparent', color: 'var(--brand-on-bg)' }} />
            </>
          )}
        </div>
      </>
    )
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <span data-testid="torre-anota" style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', minWidth: 0, overflowWrap: 'anywhere' }}>{anota}</span>
      <button
        type="button"
        onClick={() => onCambiar(t)}
        aria-label={etiquetaCambiar}
        style={{ ...botonBase, minHeight: 44, fontSize: FONT_SIZE.body, padding: '0 4px 0 12px', background: 'transparent', border: 'none', color: 'var(--brand-on-bg)', flexShrink: 0 }}
      >
        Cambiar
      </button>
    </div>
  )
}

/**
 * «Anotar» / «Finalizar» una tarjeta: si el organizador ya la anota, al anotador de la tarjeta (ahí está «Finalizar», el
 * mismo camino del anotador); si no, la hoja de cambiar anotador con «Tomar la tarjeta» elegido.
 */
function IrALaTarjeta({ tarjeta: t, anotaEl, accion, onTomar, style }: {
  tarjeta: TarjetaDeGrupo
  anotaEl: boolean
  accion: 'Anotar' | 'Finalizar'
  onTomar: (t: TarjetaDeGrupo) => void
  style: CSSProperties
}) {
  const etiqueta = `${accion} ${t.nombre}`
  if (anotaEl && t.codigo) {
    return <Link href={`/ronda-libre/${t.codigo}/score-grupo`} aria-label={etiqueta} style={{ ...botonBase, ...style }}>{accion}</Link>
  }
  return <button type="button" onClick={() => onTomar(t)} aria-label={etiqueta} style={{ ...botonBase, border: 'none', ...style }}>{accion}</button>
}

function EstadoDeLaSalidaTexto({ salida }: { salida: SalidaDeLaTorre }) {
  const { estado } = salida
  const texto = textoDelEstadoDeLaSalida(estado)
  if (enAlerta(estado)) {
    return (
      <span data-testid="torre-estado" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--status-closed-fg)', fontSize: FONT_SIZE.body, fontWeight: 600, whiteSpace: 'nowrap' }}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ display: 'inline-block', flexShrink: 0 }}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="7" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12" y2="17" />
        </svg>
        {texto}
      </span>
    )
  }
  if (estado.tipo === 'falta_finalizar') {
    return (
      <span data-testid="torre-estado" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--brand-on-bg)', fontSize: FONT_SIZE.body, fontWeight: 600, whiteSpace: 'nowrap' }}>
        <Flag size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
        {texto}
      </span>
    )
  }
  return (
    <span data-testid="torre-estado" style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.body, fontWeight: estado.tipo === 'en_curso' ? 600 : 500, whiteSpace: 'nowrap' }}>
      {texto}
    </span>
  )
}

/** Mientras llega la primera lectura: el alto de tres salidas, sin saltos al cargar. */
function Esqueleto() {
  return (
    <div aria-busy="true" aria-label="Cargando las salidas" data-testid="torre-cargando" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ ...tarjeta, height: 92, background: 'var(--surface-soft, var(--bg-surface))' }} />
      ))}
    </div>
  )
}
