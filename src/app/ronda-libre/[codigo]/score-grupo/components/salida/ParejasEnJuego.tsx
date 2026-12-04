'use client'

import type { ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { llevaHandicapDeClub } from '@/golf/ronda-libre/equipos-de-club'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import { SharedBallTeamCard } from '../SharedBallTeamCard'
import { BotonSeRetiro, FilaDelRetirado } from '../RetiroEnLaTarjeta'

/**
 * Las parejas de UNA tarjeta en la pantalla de la salida (diseño v26, ScorerPH): la tarjeta de bola compartida de
 * siempre (`SharedBallTeamCard`, cabecera `salida`), con sus golpes, drives, HCP y retiro, todo al `motor` de su
 * tarjeta. `pie`: «Finalizar …» de esta tarjeta. `detalle`: par / SI propios si difieren en la salida.
 */
export function ParejasEnJuego({ motor: m, detalle, pie, alTocar, theme }: {
  motor: MotorDeTarjeta
  detalle?: string
  pie?: ReactNode
  alTocar: () => void
  theme: ScorerTheme
}) {
  const hoyo = m.currentHole
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
      {detalle && <p style={{ margin: '0 4px', fontSize: '13px', fontWeight: 600, color: theme.textMuted }}>{detalle}</p>}
      {m.repintando && <p role="status" style={{ margin: '0 4px', fontSize: '13px', fontWeight: 600, color: 'var(--text-2)' }}>Actualizando…</p>}
      {m.teamEquipos.map(equipo => {
        const desde = m.retiro.retiradoEn(equipo.id, hoyo)
        if (desde != null) {
          return (
            <FilaDelRetirado key={equipo.id} nombre={equipo.nombre} desde={desde} deTorneo descalificado={m.retiro.descalificado(equipo.id)}
              onDeshacer={() => { alTocar(); m.retiro.deshacer(equipo.id) }} ocupado={m.retiro.enCurso || m.cerrando} />
          )
        }
        const drives = m.drivesDe(equipo)
        return (
          <SharedBallTeamCard
            key={equipo.id}
            cabecera="salida"
            equipo={equipo}
            formatoJuego={m.formatoJuego}
            modoJuego={m.modoJuego}
            currentHole={hoyo}
            par={m.par}
            totales={m.totalesDeEquipo(equipo.id)}
            foursomeInvertido={m.foursomeInvertido[equipo.id] ?? false}
            onToggleInvertido={() => { alTocar(); m.toggleFoursomeInvertido(equipo.id) }}
            onChange={(delta) => { alTocar(); m.anotarEquipo(equipo.id, delta) }}
            drives={drives}
            drivesDeshabilitados={m.congelada}
            faltaDrive={m.freno.faltaDriveEnHoyo === hoyo && drives?.driveDelHoyo == null}
            sinValorPorDefecto={m.paso.sinValorPorDefecto}
            faltaGolpe={m.paso.faltaGolpe(equipo.id)}
            theme={theme}
            onHandicap={llevaHandicapDeClub(equipo, m.modoJuego) && !m.congelada && m.handicap.puedeEscribir(equipo)
              ? () => { alTocar(); m.handicap.abrir(equipo) } : undefined}
            accion={!m.cerrando && !m.congelada && m.retiro.ofrece(equipo.id)
              ? <BotonSeRetiro etiqueta="Se retiró" nombre={equipo.nombre} disabled={m.retiro.enCurso} onClick={() => { alTocar(); m.retiro.pedir(equipo.id) }} />
              : undefined}
          />
        )
      })}
      {pie}
    </div>
  )
}
