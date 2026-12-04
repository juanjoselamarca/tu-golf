'use client'

// components/TorreDeControl.tsx
//
// Pestaña «En juego» del panel del organizador (diseño v26 EnJuego.png): el marcador de la copa arriba y una tarjeta
// por salida con el estado de su tarjeta más atrasada («Terminada», «Sin partir», «tras 6»; en rojo las alertas «Sin
// anotar · 25 min» y «Sin partir · 40 min»), la bajada de cada match o pareja y los hoyos que llegaron tarde. La fila de
// la tarjeta en alerta (solo esa, no la de su vecina de salida que sí anota) trae «Cambiar anotador» y «Anotar» a la
// vista; las demás, quién anota y un «Cambiar» discreto (el comité puede necesitarlo antes de la alerta). Si la lista
// dejó de refrescarse, lo dice arriba con la hora de los datos. «Ver scoring» y «Hoja de salida» viven en la barra fija
// del panel (TournamentActionsBar), no se repiten acá. Datos y estado: hooks/useTorreDeControl.ts.

import Link from 'next/link'
import { MarcadorDeLaCopa } from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import { enAlerta, textoDelEstadoDeLaSalida } from '@/golf/torneo/estado-de-la-salida'
import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'
import { admiteCambioDeAnotador, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { CambiarAnotadorSheet } from '../../scoring/components/CambiarAnotadorSheet'
import { useTorreDeControl } from '../hooks/useTorreDeControl'
import type { SalidaDeLaTorre } from '../hooks/salidas-de-la-torre'
import { HoyosTardiosSheet } from './HoyosTardiosSheet'
import { PasoSinContenido } from './PiezasDelPaso'

const tarjeta = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px',
  display: 'flex', flexDirection: 'column', gap: 12,
} as const
const botonBase = {
  minHeight: 52, borderRadius: 14, fontFamily: 'inherit', fontSize: 16, fontWeight: 700, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', padding: '0 16px',
} as const
/** «Actualizando…»: el botón sigue a la vista (mismo alto), pero no se puede tocar de nuevo. */
const enEspera = { cursor: 'default', opacity: 0.7 } as const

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
      {lectura.estado === 'error' && (
        <div role="alert" style={{ ...tarjeta, alignItems: 'center', textAlign: 'center' }}>
          <p style={{ margin: 0, color: 'var(--text)', fontSize: 15 }}>No pudimos cargar cómo van las salidas.</p>
          <button
            type="button"
            onClick={() => { void torre.reintentar() }}
            disabled={torre.reintentando}
            style={{ ...botonBase, background: 'transparent', color: 'var(--brand-on-bg)', border: '1.5px solid var(--brand-on-bg)', ...(torre.reintentando ? enEspera : null) }}
          >
            {torre.reintentando ? 'Actualizando…' : 'Reintentar'}
          </button>
        </div>
      )}
      {lectura.estado === 'listo' && (
        <>
          {lectura.desactualizado && (
            <div
              role="status"
              data-testid="torre-desactualizada"
              style={{ ...tarjeta, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '4px 4px 4px 16px' }}
            >
              <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>
                {lectura.soloFaltanResultados
                  ? 'Resultados de los matches sin actualizar'
                  : lectura.horaDeLosDatos ? `Sin conexión · datos de las ${lectura.horaDeLosDatos}` : 'Sin conexión'}
              </span>
              <button
                type="button"
                onClick={() => { void torre.reintentar() }}
                disabled={torre.reintentando}
                style={{ ...botonBase, minHeight: 44, fontSize: 15, padding: '0 12px', background: 'transparent', border: 'none', color: 'var(--brand-on-bg)', ...(torre.reintentando ? enEspera : null) }}
              >
                {torre.reintentando ? 'Actualizando…' : 'Reintentar'}
              </button>
            </div>
          )}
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
  // Con dos matches en la salida, cada fila dice de cuál es (la urgente es la del match atrasado).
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
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>
            {titulo}
            {salida.hora && <span style={{ fontWeight: 400, fontSize: 15, color: 'var(--text-2)' }}> · {salida.hora}</span>}
          </h3>
          <EstadoDeLaSalidaTexto salida={salida} />
        </div>
        {salida.bajada.length > 0 && (
          <p data-testid="torre-bajada" style={{ margin: '4px 0 0', fontSize: 16, lineHeight: 1.4, color: 'var(--text-2)', overflowWrap: 'anywhere' }}>
            {salida.bajada.join(' · ')}
          </p>
        )}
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
            style={{ flexShrink: 0, minWidth: 30, height: 30, borderRadius: 15, background: 'var(--brand)', color: 'var(--brand-dark)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, padding: '0 6px' }}
          >
            {salida.tardios.hoyos}
          </span>
          <span style={{ flex: 1 }}>
            <span className="sr-only">{salida.tardios.hoyos} </span>
            {salida.tardios.hoyos === 1 ? 'Hoyo que llegó tarde' : 'Hoyos que llegaron tarde'}
          </span>
          <span aria-hidden="true" style={{ color: 'var(--text-2)', fontSize: 20 }}>›</span>
        </button>
      )}

      {cambiables.map((t) => {
        const anota = textoDeQuienAnota(t, userId)
        const anotaEl = t.anotador?.userId === userId
        const quien = [variosMatches ? t.nombre : null, anota].filter(Boolean).join(' · ')
        const estadoDeLaTarjeta = salida.estadoDeTarjeta[t.grupoId]
        if (estadoDeLaTarjeta && enAlerta(estadoDeLaTarjeta)) {
          return (
            <div key={t.grupoId} data-testid="torre-tarjeta" data-alerta="true" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {quien && (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-2)', overflowWrap: 'anywhere' }}>
                  {variosMatches ? (
                    <>
                      <strong style={{ color: 'var(--status-closed-fg)', fontWeight: 700 }}>{t.nombre}</strong>
                      {anota ? ` · ${anota}` : ''}
                    </>
                  ) : quien}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => onCambiar(t)}
                  aria-label={`Cambiar anotador de ${t.nombre}`}
                  style={{ ...botonBase, flex: 1, background: 'transparent', color: 'var(--brand-on-bg)', border: '1.5px solid var(--brand-on-bg)' }}
                >
                  Cambiar anotador
                </button>
                {anotaEl && t.codigo ? (
                  <Link href={`/ronda-libre/${t.codigo}/score-grupo`} aria-label={`Anotar ${t.nombre}`} style={{ ...botonBase, color: 'var(--brand-on-bg)' }}>
                    Anotar
                  </Link>
                ) : (
                  <button type="button" onClick={() => onAnotar(t)} aria-label={`Anotar ${t.nombre}`} style={{ ...botonBase, background: 'transparent', border: 'none', color: 'var(--brand-on-bg)' }}>
                    Anotar
                  </button>
                )}
              </div>
            </div>
          )
        }
        return (
          <div key={t.grupoId} data-testid="torre-tarjeta" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 4 }}>
            <span style={{ fontSize: 14, color: 'var(--text-2)', minWidth: 0, overflowWrap: 'anywhere' }}>{quien}</span>
            <button
              type="button"
              onClick={() => onCambiar(t)}
              aria-label={`Cambiar anotador de ${t.nombre}`}
              style={{ ...botonBase, minHeight: 44, fontSize: 15, padding: '0 4px 0 12px', background: 'transparent', border: 'none', color: 'var(--brand-on-bg)', flexShrink: 0 }}
            >
              Cambiar
            </button>
          </div>
        )
      })}
    </li>
  )
}

function EstadoDeLaSalidaTexto({ salida }: { salida: SalidaDeLaTorre }) {
  const { estado } = salida
  const texto = textoDelEstadoDeLaSalida(estado)
  if (enAlerta(estado)) {
    return (
      <span data-testid="torre-estado" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--status-closed-fg)', fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap' }}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ display: 'inline-block', flexShrink: 0 }}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="7" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12" y2="17" />
        </svg>
        {texto}
      </span>
    )
  }
  return (
    <span data-testid="torre-estado" style={{ color: 'var(--text-2)', fontSize: 16, fontWeight: estado.tipo === 'en_curso' ? 600 : 500, whiteSpace: 'nowrap' }}>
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
