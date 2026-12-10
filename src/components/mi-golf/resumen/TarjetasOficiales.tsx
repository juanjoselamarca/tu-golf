// «Tus tarjetas oficiales» (FedeGolf) del Resumen, en sus cinco estados: no vinculado
// (invitación), requiere reconexión, sin índice vigente, vinculado sin tarjetas y vinculado.
// Lee solo lo guardado (`historical_rounds` FedeGolf): pintar no llama a fedegolf.cl. «Ver todas
// tus tarjetas» abre la lista en vivo (`FedegolfIndiceModal`), que sí consulta al tocar.
import { LOGO_FEDEGOLF } from '@/lib/fedegolf/marca'
import { ChevronRight, LinkIcon } from '@/components/icons'
import { TEXTO_SIN_INDICE_VIGENTE } from '@/lib/fedegolf/estado-vinculo'
import type { PanelFedegolfVM, TarjetaFedegolfVM } from '@/lib/mi-golf/view-models'
import { formatDate } from '@/lib/format'
import { VincularFedegolfBoton } from '@/components/fedegolf/VincularFedegolfBoton'
import { diferencialALaDecima } from '@/lib/mi-golf/resumen-presentacion'
import { AvisoCorto, BloqueError, BOTON_PRIMARIO, ENLACE, SECUNDARIO, TARJETA, TEXTO_NO_CARGO } from './piezas'


function Invitacion({ titulo, texto, accion }: { titulo: string; texto: string; accion: string }) {
  return (
    <div style={{ ...TARJETA, padding: '24px 16px', textAlign: 'center' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO_FEDEGOLF} alt="FedeGolf" width={48} height={48} style={{ borderRadius: 8 }} />
      <b style={{ display: 'block', fontSize: 18, fontWeight: 600, marginTop: 12, color: 'var(--text)' }}>{titulo}</b>
      <p style={{ ...SECUNDARIO, margin: '8px auto 0', maxWidth: 280, lineHeight: 1.45 }}>{texto}</p>
      <VincularFedegolfBoton style={{ ...BOTON_PRIMARIO, width: '100%', marginTop: 16, minHeight: 48 }}>{accion}</VincularFedegolfBoton>
    </div>
  )
}

function Fila({ t }: { t: TarjetaFedegolfVM }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 48px 88px', alignItems: 'center', minHeight: 56, borderTop: '1px solid var(--surface-border)', padding: '6px 0' }}>
      <div style={{ minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{t.club.nombre}</b>
        <span style={SECUNDARIO}>{[formatDate(t.fecha, 'dia-semana'), t.hoyos === 9 ? '9 hoyos' : null].filter(Boolean).join(', ')}</span>
      </div>
      <div className="num" style={{ textAlign: 'right', fontSize: 16, color: 'var(--text)' }}>{t.gross ?? '—'}</div>
      <div className="num" style={{ textAlign: 'right', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>
        {t.diferencial != null ? diferencialALaDecima(t.diferencial) : '—'}
      </div>
    </div>
  )
}

export function TarjetasOficiales({ panel, abrirTodas }: { panel: PanelFedegolfVM; abrirTodas: () => void }) {
  if (panel.estado === 'error') return <BloqueError />
  const { vinculo, tarjetas, actualizado } = panel
  if (vinculo.estado === 'no_vinculado') {
    return <Invitacion titulo="Vincula tu cuenta FedeGolf" texto="Trae tu índice oficial y tus últimas tarjetas. Golfers+ solo las lee." accion="Vincular FedeGolf" />
  }
  // Reconectar y sin índice vigente: el botón o el ícono con dos o tres palabras, sin frase (regla de Juanjo 9-dic).
  const reconectar = vinculo.estado === 'requiere_reconexion'
  const sinIndice = vinculo.estado === 'sin_indice_vigente'
  const subtitulo = reconectar || sinIndice ? null : actualizado
  const filas = tarjetas.estado === 'ok' ? tarjetas.filas : []
  return (
    <div style={TARJETA}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 16 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_FEDEGOLF} alt="" width={40} height={40} style={{ borderRadius: 8 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>Tus tarjetas oficiales</b>
          {subtitulo && <span style={SECUNDARIO}>{subtitulo}</span>}
          {sinIndice && <AvisoCorto texto={TEXTO_SIN_INDICE_VIGENTE} />}
        </div>
      </div>
      {reconectar && (
        <div style={{ padding: '0 16px 16px' }}>
          <VincularFedegolfBoton reconectar style={{ ...BOTON_PRIMARIO, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <LinkIcon aria-hidden size={18} strokeWidth={1.75} style={{ flex: 'none' }} />
            Reconectar
          </VincularFedegolfBoton>
        </div>
      )}
      {tarjetas.estado === 'error' && (
        <div style={{ padding: '0 16px 16px' }}><AvisoCorto texto={TEXTO_NO_CARGO} /></div>
      )}
      {tarjetas.estado === 'ok' && filas.length === 0 && (
        <p style={{ ...SECUNDARIO, margin: 0, padding: '0 16px 16px' }}>Aún no hay tarjetas oficiales en tu cuenta FedeGolf.</p>
      )}
      {filas.length > 0 && (
        <div style={{ padding: '0 16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 48px 88px', fontSize: 13, color: 'var(--text-2)', padding: '8px 0', borderTop: '1px solid var(--surface-border)' }}>
            <span>Últimas tarjetas</span>
            <span style={{ textAlign: 'right' }}>Score</span>
            <span style={{ textAlign: 'right' }}>Diferencial</span>
          </div>
          {filas.map((t) => <Fila key={t.id} t={t} />)}
        </div>
      )}
      {!reconectar && filas.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '2px 16px', borderTop: '1px solid var(--surface-border)' }}>
          <button type="button" onClick={abrirTodas} style={ENLACE}>Ver todas tus tarjetas <ChevronRight aria-hidden size={16} /></button>
        </div>
      )}
    </div>
  )
}
