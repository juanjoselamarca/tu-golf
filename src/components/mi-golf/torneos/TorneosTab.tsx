// Pestaña Torneos de Mi Golf (mockup v4 `torneos.png`): Unirme · Organizar, y tus torneos en tres listas: los que
// juegas (por fecha, con lo que apura destacado), los que organizas (con sus inscritos y el menú del organizador; los
// dos de un evento de dos formatos en una fila) y los terminados. Juegas y Organizas sin torneos no se muestran;
// Terminados vacío lo dice. Cada lista que no cargó lo dice sola, con un único «Reintentar» arriba.
import Link from 'next/link'
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import type { FilaOrganizasVM, TorneoQueJuegoVM, TorneoVM, TorneosVM } from '@/lib/mi-golf/view-models'
import { lugarYFecha } from '@/lib/mi-golf/resumen-presentacion'
import { estadoEnJuegas, rotuloDeInscritos, torneosConErrores } from '@/lib/mi-golf/rondas-torneos-presentacion'
import { RUTA_ORGANIZAR_TORNEO, RUTA_UNIRME_A_TORNEO, rutaDelTorneo } from '@/lib/rutas'
import { rutaDeLaPortadaParaRevisar } from '@/golf/torneo/entrada-del-evento'
import { Ticket, Trophy } from '@/components/icons'
import TournamentCardMenu from '@/components/TournamentCardMenu'
import { Reintentar } from '../resumen/Reintentar'
import { BloqueError, Chevron, H2, Monograma, SECCION, SECUNDARIO } from '../resumen/piezas'

const FILA: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '12px 0', textDecoration: 'none' }
const NOMBRE: CSSProperties = { display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }
const LI: CSSProperties = { borderBottom: '1px solid var(--surface-border)' }
const UL: CSSProperties = { listStyle: 'none', margin: '4px 0 0', padding: 0 }

type Icono = ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>

function Accion({ href, icono: I, children }: { href: string; icono: Icono; children: ReactNode }) {
  return (
    <Link href={href} style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 12,
      background: 'var(--bg-surface)', border: '1px solid var(--surface-border-strong)', color: 'var(--text)',
      fontSize: 16, fontWeight: 600, textDecoration: 'none',
    }}>
      <I aria-hidden size={20} strokeWidth={1.75} />
      {children}
    </Link>
  )
}

function Seccion({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} style={SECCION}>
      <h2 id={id} style={H2}>{titulo}</h2>
      {children}
    </section>
  )
}

function FilaJuegas({ t }: { t: TorneoQueJuegoVM }) {
  const estado = estadoEnJuegas(t)
  return (
    <li style={LI}>
      <Link href={rutaDelTorneo(t.slug)} style={FILA}>
        {t.club && <Monograma texto={t.club.monograma} />}
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={NOMBRE}>{t.nombre}</b>
          <span style={SECUNDARIO}>{lugarYFecha(t.club, t.fechaInicio)}</span>
        </span>
        <span style={estado.destacado
          ? { fontSize: 16, fontWeight: 600, color: 'var(--text)', textAlign: 'right' }
          : { ...SECUNDARIO, textAlign: 'right' }}>
          {estado.texto}
        </span>
      </Link>
    </li>
  )
}

function FilaOrganizas({ fila }: { fila: FilaOrganizasVM }) {
  if (fila.tipo === 'evento') {
    const e = fila.evento
    return (
      <li style={LI}>
        <Link href={rutaDeLaPortadaParaRevisar(e.slug)} data-testid="mi-golf-evento" style={FILA}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={NOMBRE}>{e.nombre}</b>
            <span style={SECUNDARIO}>{[e.etiqueta, ...e.formatos].join(' · ')}</span>
          </span>
          <Chevron />
        </Link>
      </li>
    )
  }
  const t = fila.torneo
  return (
    <li style={{ ...LI, display: 'flex', alignItems: 'center', gap: 12 }}>
      <Link href={rutaDelTorneo(t.slug)} style={{ ...FILA, flex: 1, minWidth: 0 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={NOMBRE}>{t.nombre}</b>
          <span style={SECUNDARIO}>{t.etiqueta}</span>
        </span>
        <span style={{ ...SECUNDARIO, textAlign: 'right' }}>
          <b className="num" style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{t.inscritos}</b>{' '}
          {rotuloDeInscritos(t.inscritos)}
        </span>
      </Link>
      <TournamentCardMenu slug={t.slug} isActive={t.estadoDelTorneo === 'en_curso'} nombre={t.nombre} />
    </li>
  )
}

function FilaTerminado({ t }: { t: TorneoVM }) {
  return (
    <li style={LI}>
      <Link href={rutaDelTorneo(t.slug)} style={FILA}>
        {t.club && <Monograma texto={t.club.monograma} />}
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={NOMBRE}>{t.nombre}</b>
          <span style={SECUNDARIO}>{lugarYFecha(t.club, t.fechaInicio)}</span>
        </span>
        <Chevron />
      </Link>
    </li>
  )
}

export function TorneosTab({ vm }: { vm: TorneosVM }) {
  const { juegas, organizas, terminados } = vm
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px 48px' }}>
      {torneosConErrores(vm) && <Reintentar />}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 16 }}>
        <Accion href={RUTA_UNIRME_A_TORNEO} icono={Ticket}>Unirme</Accion>
        <Accion href={RUTA_ORGANIZAR_TORNEO} icono={Trophy}>Organizar</Accion>
      </div>

      {juegas.estado === 'error' ? (
        <Seccion id="mg-juegas" titulo="Juegas"><BloqueError /></Seccion>
      ) : juegas.torneos.length > 0 && (
        <Seccion id="mg-juegas" titulo="Juegas">
          <ul style={UL}>{juegas.torneos.map((t) => <FilaJuegas key={t.id} t={t} />)}</ul>
        </Seccion>
      )}

      {organizas.estado === 'error' ? (
        <Seccion id="mg-organizas" titulo="Organizas"><BloqueError /></Seccion>
      ) : organizas.filas.length > 0 && (
        <Seccion id="mg-organizas" titulo="Organizas">
          <ul style={UL}>
            {organizas.filas.map((f) => <FilaOrganizas key={f.tipo === 'evento' ? f.evento.id : f.torneo.id} fila={f} />)}
          </ul>
        </Seccion>
      )}

      <Seccion id="mg-terminados" titulo="Terminados">
        {terminados.estado === 'error' ? (
          <BloqueError />
        ) : terminados.torneos.length === 0 ? (
          <p style={{ ...SECUNDARIO, margin: 0, padding: '16px 0', borderBottom: '1px solid var(--surface-border)' }}>
            Aún no tienes torneos terminados.
          </p>
        ) : (
          <ul style={UL}>{terminados.torneos.map((t) => <FilaTerminado key={t.id} t={t} />)}</ul>
        )}
      </Seccion>
    </div>
  )
}
