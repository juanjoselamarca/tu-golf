#!/usr/bin/env node
/**
 * scripts/monitor/uptime.mjs — monitor de disponibilidad de Golfers+ con alerta Telegram.
 *
 * Por qué: el 02-oct-2026 la instancia de Supabase se colgó de 19:33 a 23:55 (Chile) y
 * NADIE se enteró en 4 h 20 min: el scorer smoke programado falló sin avisar a nadie y
 * los usuarios lo reportaron a Juanjo. Ver memoria project_incidente_caida_supabase_02oct.
 *
 * Qué revisa (lo mismo que ve un jugador, sin crear datos):
 *   web   — https://golfersplus.vercel.app/login responde 200
 *   db    — PostgREST: select trivial a `courses` con la anon key (pública)
 *   auth  — /auth/v1/health de Supabase
 *
 * Avisa solo en CAMBIOS de estado (caída / vuelta) y nunca por un blip aislado:
 *   --local   Task Scheduler del PC cada 5 min. Caída = 2 chequeos fallidos seguidos, y el aviso lo da GitHub tras
 *             mirarla desde fuera (el PC le pide una corrida de uptime.yml; ver gestionarAviso, 29-dic-2026).
 *             Estado fuera de OneDrive (%LOCALAPPDATA%\GolfersPlus\monitor), escritura atómica.
 *             Salud, logs y reinicio por la Management API con SUPABASE_MONITOR_TOKEN (.env.local del PC):
 *             token acotado al proyecto de prod con Project Settings de lectura y escritura y Logs de
 *             lectura, sin acceso a la base.
 *   --gha     GitHub Actions: lo pide el PC al ver una caída (confirmación desde fuera) y corre solo cada 10 min
 *             como respaldo con el PC apagado (el cron de GitHub se atrasa horas). Caída = falla dos veces
 *             con 25 s de diferencia. Estado = conclusión (success/failure) de la última corrida
 *             terminada; la conclusión significa "caída AVISADA", así un Telegram fallido se reintenta.
 *   --notify "<texto>"  Aviso suelto (lo usa el scorer smoke cuando falla fuera de un PR).
 *
 * Límite conocido del modo --gha (respaldo): si la API de GitHub falla justo en la corrida en que
 * prod vuelve, ese "volvió" se pierde (no hay estado externo). El monitor del PC no tiene ese límite.
 */

import { readFileSync, writeFileSync, renameSync, mkdirSync, appendFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { sendNew } from '../ceo/telegram.mjs';
import { projectRefDe } from '../lib/supabase-ref.mjs';

const SITE = 'https://golfersplus.vercel.app';
const REPO_GH = 'juanjoselamarca/tu-golf';
const TIMEOUT_MS = 15_000;
const GHA_RETRY_MS = 25_000;
export const FAILS_TO_ALERT = 2;
/**
 * Dos fallas separadas por más de esto NO son "seguidas": la anterior no cuenta. El 20-oct-2026 el PC estuvo
 * saturado 13 h (Task Scheduler mató el monitor 141 veces al límite de 2 min); una falla de las 12:11Z se sumó a
 * otra de las 17:16Z y avisó "CAÍDA de 310 min" que nunca ocurrió (prod sirvió todo el día). 3× el intervalo de 5 min.
 */
export const STALE_CHECK_MS = 15 * 60_000;
/** Si node tardó más que esto en arrancar, el PC está saturado: un timeout de 15 s es del PC, no de prod. */
export const ARRANQUE_LENTO_S = 30;
const RUNBOOK = 'Runbook: memoria project_incidente_caida_supabase_02oct (health API → logs → restart por Management API).';

/**
 * Pura → testeable. Un 403 con `x-vercel-mitigated: challenge` es el desafío anti-bots de Vercel contra ESTA IP
 * (09-oct-2026: tras un día de pruebas automatizadas desde el PC, Vercel desafiaba sólo a esta red; desde GitHub
 * la web respondía 200). No es una caída: no alerta. La capa de GitHub (uptime.yml) sí verifica la web.
 */
export function resultadoDeSondeo(name, status, headers, ms) {
  if (status === 403 && headers?.get?.('x-vercel-mitigated') === 'challenge') {
    return { name, ok: true, status, desafio: true, detail: `403 en ${ms} ms: desafío anti-bots de Vercel a esta IP (no es caída)` };
  }
  return { name, ok: status >= 200 && status < 400, status, detail: `${status} en ${ms} ms` };
}

async function probe(name, url, init = {}) {
  const t = Date.now();
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    await r.arrayBuffer();
    return resultadoDeSondeo(name, r.status, r.headers, Date.now() - t);
  } catch (e) {
    return { name, ok: false, status: 0, detail: e.name === 'TimeoutError' ? `sin respuesta en ${TIMEOUT_MS / 1000} s` : e.message };
  }
}

/** Corre los 3 chequeos en paralelo. → { ok, results } */
export async function checkAll(env = process.env) {
  const sb = env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const results = await Promise.all([
    probe('web', `${SITE}/login`),
    probe('db', `${sb}/rest/v1/courses?select=id&limit=1`, { headers: { apikey: anon, Authorization: `Bearer ${anon}` } }),
    probe('auth', `${sb}/auth/v1/health`, { headers: { apikey: anon } }),
  ]);
  return { ok: results.every(r => r.ok), results };
}

/** Estado leído de disco, saneado campo a campo (un archivo corrupto no puede silenciar la alerta). */
export function sanitizeState(raw) {
  const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return {
    fails: Number.isInteger(raw?.fails) && raw.fails >= 0 ? raw.fails : 0,
    down: raw?.down === true,
    downSince: num(raw?.downSince),
    firstFail: num(raw?.firstFail),
  };
}

/** Momento del último chequeo guardado: ms (desde 22-oct-2026) o ISO (estado anterior); null si falta o es basura. */
export function ultimoChequeo(raw) {
  const v = raw?.lastCheck;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  return null;
}

/**
 * Pura. Un chequeo FALLIDO desde un PC saturado (node tardó > ARRANQUE_LENTO_S en llegar a correr; el 20-oct-2026
 * tardó 87 s y 103 s) no es evidencia de nada: no cuenta como falla ni como chequeo, solo se registra en el log.
 * Un OK cuenta siempre: si prod respondió, respondió. → { confiable, motivo }
 */
export function chequeoConfiable({ ok, arranqueS }) {
  if (ok || !(arranqueS > ARRANQUE_LENTO_S)) return { confiable: true, motivo: null };
  return { confiable: false, motivo: `PC saturado: node tardó ${Math.round(arranqueS)} s en arrancar (> ${ARRANQUE_LENTO_S} s); la falla no cuenta` };
}

/**
 * Máquina de estados del monitor local (pura).
 * → { state, alert: null | 'down' | 'up', downSince? }
 */
export function nextState(rawState, ok, now) {
  const s = sanitizeState(rawState);
  if (ok) {
    if (s.down) return { state: { fails: 0, down: false, downSince: null, firstFail: null }, alert: 'up', downSince: s.downSince };
    return { state: { ...s, fails: 0, firstFail: null }, alert: null };
  }
  // "Seguidas" = con el chequeo anterior reciente. Si el monitor estuvo ciego (STALE_CHECK_MS), la falla previa no
  // cuenta: esta es la primera. Una caída YA avisada no se olvida por esto: sale solo con un OK.
  const prev = ultimoChequeo(rawState);
  const stale = !s.down && prev != null && now - prev > STALE_CHECK_MS;
  const fails = stale ? 1 : s.fails + 1;
  const firstFail = stale || s.fails === 0 || s.firstFail == null ? now : s.firstFail;
  if (!s.down && fails >= FAILS_TO_ALERT) {
    return { state: { fails, down: true, downSince: firstFail, firstFail }, alert: 'down' };
  }
  return { state: { ...s, fails, firstFail }, alert: null };
}

/**
 * Auto-recuperación (03-oct-2026). Juanjo: "no me interesa la alerta si tú no te enteras… te tiene que
 * saltar a ti". El arreglo que funcionó el 02-oct fue reiniciar la instancia por la Management API, así
 * que el monitor lo hace solo, con salvaguardas contra un reinicio injustificado o en bucle:
 *   - la caída ya está confirmada (FAILS_TO_ALERT chequeos seguidos);
 *   - falla db o auth y la falla es de base COLGADA (timeout, red o ≥500). Un 4xx es la base respondiendo
 *     (RLS, key vencida): reiniciar no lo arregla;
 *   - la web SÍ responde: si tampoco responde, lo más probable es que el PC perdió internet;
 *   - la API de Supabase no dice que la base está sana ni que ya está reiniciando/levantando;
 *   - como máximo un reinicio cada RESTART_COOLDOWN_MS y MAX_REINICIOS_POR_CAIDA por caída; después se escala
 *     a acción manual (un reinicio que no la levanta no se repite para siempre);
 *   - el estado (`lastRestart`) se guarda ANTES de reiniciar: si no se puede guardar, no se reinicia
 *     (sin estado persistido, el próximo chequeo volvería a reiniciar encima del primero).
 */
export const RESTART_COOLDOWN_MS = 60 * 60_000;
export const MAX_REINICIOS_POR_CAIDA = 2;
// Tras un reinicio la base tarda ~5-6 min en volver: antes de este plazo no se escala ni se reintenta.
export const GRACIA_TRAS_REINICIO_MS = 10 * 60_000;
// `/health?services=db` solo emite COMING_UP | ACTIVE_HEALTHY | UNHEALTHY: COMING_UP = ya está levantando.
export const ESTADOS_EN_TRANSICION = ['COMING_UP'];

const colgada = r => r && r.ok === false && (r.status === 0 || r.status >= 500);

/** Pura → testeable. apiDb = { healthy, status } de la health API de Supabase, o null si no se pudo leer. */
export function debeReiniciar({ down, results, apiDb, lastRestart, reinicios = 0, now }) {
  if (!down) return { reiniciar: false, motivo: 'arriba' };
  const por = n => results.find(r => r.name === n);
  if (!colgada(por('db')) && !colgada(por('auth'))) {
    const falla4xx = [por('db'), por('auth')].some(r => r?.ok === false);
    return { reiniciar: false, motivo: falla4xx ? 'la base responde 4xx: no está colgada, reiniciar no lo arregla' : 'falla solo la web (Vercel), no la base' };
  }
  if (por('web')?.ok === false) return { reiniciar: false, motivo: 'la web tampoco responde: probable falta de internet del PC' };
  // Sin confirmación de Supabase no se reinicia a ciegas: un corte parcial de red del PC (Vercel sí, Supabase no)
  // tumbaría prod ~6 min por nada (hallazgo del diagnóstico automático, 03-oct). El 02-oct la health API SÍ
  // respondía (db no sana), así que la caída real se sigue cubriendo.
  if (apiDb == null) return { reiniciar: false, motivo: 'no pude confirmar con la API de Supabase: no reinicio a ciegas' };
  if (apiDb.healthy === true) return { reiniciar: false, motivo: 'la API de Supabase dice que la base está sana' };
  if (apiDb?.status && ESTADOS_EN_TRANSICION.includes(apiDb.status)) return { reiniciar: false, motivo: `Supabase ya la está levantando (${apiDb.status})` };
  const desdeUltimo = typeof lastRestart === 'number' ? now - lastRestart : Infinity;
  if (desdeUltimo < GRACIA_TRAS_REINICIO_MS) return { reiniciar: false, motivo: 'esperando que el último reinicio levante' };
  if (reinicios >= MAX_REINICIOS_POR_CAIDA) return { reiniciar: false, motivo: 'escalar', escalar: true };
  if (desdeUltimo < RESTART_COOLDOWN_MS) return { reiniciar: false, motivo: 'ya se reinició hace menos de 1 h' };
  return { reiniciar: true, motivo: 'base colgada confirmada' };
}

/**
 * Ejecuta la decisión con dependencias inyectadas (testeable): guardar ANTES de reiniciar, avisos honestos.
 * → { lastRestart, reinicios, escalado } para el estado.
 */
export async function aplicarReinicio({ decision, estado, now, guardar, reiniciar, avisar }) {
  const { lastRestart = null, reinicios = 0, escalado = false } = estado;
  if (decision.escalar) {
    // escalado solo queda en true si el aviso salió: si Telegram falla, se reintenta en el próximo chequeo.
    if (escalado) return { lastRestart, reinicios, escalado };
    const salio = await avisar(`🆘 Golfers+: la base sigue sin responder después de ${reinicios} intentos de reinicio automático. Necesita acción manual.\n${RUNBOOK}`);
    return { lastRestart, reinicios, escalado: salio === true };
  }
  if (!decision.reiniciar) return { lastRestart, reinicios, escalado };
  const nuevo = { lastRestart: now, reinicios: reinicios + 1, escalado };
  if (!guardar(nuevo)) {
    await avisar(`⚠️ Golfers+: la base no responde y NO la reinicié: no pude guardar el estado del monitor (reiniciar sin estado puede encadenar reinicios). Hazlo a mano.\n${RUNBOOK}`);
    return { lastRestart, reinicios, escalado };
  }
  // lastRestart queda en `now` aunque el POST falle: un timeout puede haber disparado el reinicio igual.
  const res = await reiniciar();
  await avisar(res.ok
    ? `🔧 Golfers+: la base no respondía y la reinicié automáticamente (${res.texto}). Te aviso cuando vuelva.`
    : `❌ Golfers+: la base no responde y el reinicio automático falló (${res.texto}). Necesita acción manual.\n${RUNBOOK}`)
  return nuevo;
}

/** Salud de la base según la API de Supabase → { healthy, status } o null si no se pudo consultar. */
async function apiSaludDb(env = process.env) {
  const ref = projectRefDe(env.NEXT_PUBLIC_SUPABASE_URL);
  if (!env.SUPABASE_MONITOR_TOKEN || !ref) return null;
  try {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/health?services=db`, {
      headers: { Authorization: `Bearer ${env.SUPABASE_MONITOR_TOKEN}` }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return null;
    const db = (await r.json()).find?.(s => s.name === 'db');
    return db ? { healthy: db.healthy === true, status: db.status ?? null } : null;
  } catch { return null; }
}

/** Reinicia la instancia por la Management API → { ok, texto }. */
async function reiniciarBase(env = process.env) {
  const ref = projectRefDe(env.NEXT_PUBLIC_SUPABASE_URL);
  if (!env.SUPABASE_MONITOR_TOKEN || !ref) return { ok: false, texto: 'falta SUPABASE_MONITOR_TOKEN o la URL de Supabase' };
  try {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/restart`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.SUPABASE_MONITOR_TOKEN}` }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return r.ok ? { ok: true, texto: `HTTP ${r.status}, vuelve en ~5 min` } : { ok: false, texto: `HTTP ${r.status}` };
  } catch (e) { return { ok: false, texto: e.message }; }
}

/** Si el aviso no salió, el estado vuelve atrás para reintentarlo en el próximo chequeo. */
export function afterSend(next, sent) {
  if (sent || !next.alert) return next.state;
  return next.alert === 'down' ? { ...next.state, down: false } : { ...next.state, down: true, downSince: next.downSince };
}

const hora = ms => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' });

export function downMessage(results, since, source) {
  const lines = results.map(r => `${r.ok ? '✅' : '❌'} ${r.name}: ${r.detail}`);
  return `🔴 Golfers+ CAÍDA (${source})${since ? ` desde ${hora(since)}` : ''}\n${lines.join('\n')}\n\n${RUNBOOK}`;
}

export function upMessage(since, now, source) {
  const min = since ? Math.round((now - since) / 60000) : null;
  return `✅ Golfers+ volvió (${source})${min != null ? ` — estuvo caída ~${min} min` : ''}.`;
}

/** Envía por Telegram (fuente única: scripts/ceo/telegram.mjs). → true si salió. */
export async function telegram(text) {
  const body = process.env.MONITOR_TEST === '1' ? `[PRUEBA] ${text}` : text;
  const id = await sendNew(body, msg => console.log(msg));
  if (!id) console.log(`Aviso NO enviado por Telegram:
${body}`);
  return Boolean(id);
}

/**
 * Confirmación desde fuera (29-dic-2026). El 28-dic el monitor del PC avisó dos caídas que no existieron: a las 15:50Z
 * fallaron las tres sondas a la vez (la red del PC) y a las 20:26Z la web no respondió en 15 s con el PC saturado
 * (en el chequeo de las 20:06Z node había tardado 1198 s en arrancar; db y auth respondían). GitHub, Supabase y los
 * logs veían prod sana. Desde ahora el PC no avisa una caída por su cuenta:
 *   - al verla le pide al monitor de GitHub (uptime.yml, workflow_dispatch) que la mire desde fuera; GitHub avisa si la
 *     confirma y avisa «volvió» con su propio estado. Mientras el PC la siga viendo caída la vuelve a pedir cada
 *     REDISPARO_MS (la primera pudo ver un blip, o su Telegram pudo fallar; GitHub no repite un aviso ya dado);
 *   - el PC vigila que GitHub de verdad la haya revisado: aceptar la corrida no es correrla (cola de Actions atrasada,
 *     checkout caído, gh sin sesión). Si a los PLAZO_GITHUB_MS de verla caída ninguna corrida pedida terminó su
 *     chequeo, avisa el PC, salvo que no haya respondido ninguna sonda (sin red del PC: no hay nada que avisar);
 *   - al volver, pide corridas hasta ver una que terminó arriba: si GitHub quedara marcado como caído, el «volvió» no
 *     saldría y la caída siguiente tampoco (su aviso depende de la conclusión de la corrida anterior).
 * Límite: una caída intermitente que GitHub ve arriba en cada corrida (cada una reintenta a los 25 s) no se avisa;
 * con ~50 % de fallas la ve en ~1 de cada 4 corridas, o sea en menos de una hora.
 */
export const REDISPARO_MS = 15 * 60_000;
export const PLAZO_GITHUB_MS = 10 * 60_000;
/** El createdAt de GitHub se compara con el reloj del PC, que puede ir adelantado: una corrida hasta 2 min «anterior» cuenta. */
export const MARGEN_RELOJ_MS = 2 * 60_000;
/** Nombre del paso que chequea prod en uptime.yml (un test lo ata al workflow). */
export const PASO_CHEQUEO_GHA = 'Revisar web, base de datos y auth';
const GH_TIMEOUT_MS = 15_000;

/** Pura. Las tres sondas sin respuesta (timeout o red; status 0) = lo más probable es que el PC no tenga red. */
export const sinRedDelPc = results => results.length > 0 && results.every(r => !r.ok && r.status === 0);

/** Pura. Estado de los avisos guardado entre chequeos, saneado. */
export function estadoDeAvisos(raw) {
  const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return {
    pedidaDesde: num(raw?.pedidaDesde), ultimaPedida: num(raw?.ultimaPedida), vueltaDesde: num(raw?.vueltaDesde),
    avisoLocal: raw?.avisoLocal === true,
  };
}

/**
 * Avisos del monitor del PC, con dependencias inyectadas (testeable).
 *   next  — salida de nextState · estado — lo guardado del chequeo anterior (ver estadoDeAvisos)
 *   pedir() → true si GitHub aceptó la corrida
 *   leerCorridas(desde, { pasos }) → [{ creada: ms, resultado: 'caida' | 'arriba' | 'otro' }] de uptime.yml terminadas desde `desde`,
 *     o null si no pudo ('caida' = su paso de chequeo falló; 'otro' = falló por otra cosa: checkout, o su Telegram no salió)
 *   avisar(texto) → true si salió el Telegram
 * → { sent, confirmada, motivo, ...estado nuevo }. sent=false solo con el «volvió» del PC sin salir (afterSend reintenta).
 */
export async function gestionarAviso({ next, results, estado, now, pedir, leerCorridas, avisar }) {
  const e = estadoDeAvisos(estado);
  const tocaPedir = () => e.ultimaPedida == null || now - e.ultimaPedida >= REDISPARO_MS;
  if (next.alert === 'up') {
    const salio = e.avisoLocal ? await avisar(upMessage(next.downSince, now, 'monitor PC')) : true;
    // Al volver se pide siempre; si el «volvió» del PC no salió, afterSend repite 'up' en cada chequeo y ahí se respeta
    // REDISPARO_MS para no pedir cada 5 min.
    const repetido = e.vueltaDesde != null;
    const pedida = !repetido || tocaPedir() ? await pedir() : false;
    return { sent: salio, confirmada: false, motivo: 'volvió: le pido a GitHub que lo vea',
      pedidaDesde: null, ultimaPedida: pedida ? now : e.ultimaPedida, vueltaDesde: e.vueltaDesde ?? now, avisoLocal: e.avisoLocal && !salio };
  }
  if (!next.state.down) {
    if (e.vueltaDesde == null) return { sent: true, confirmada: false, motivo: null, pedidaDesde: null, ultimaPedida: null, vueltaDesde: null, avisoLocal: false };
    const corridas = await leerCorridas(e.vueltaDesde - MARGEN_RELOJ_MS, { pasos: false }); // solo importa 'arriba'
    if (corridas?.some(r => r.resultado === 'arriba' && r.creada >= e.vueltaDesde - MARGEN_RELOJ_MS)) {
      return { sent: true, confirmada: false, motivo: 'GitHub también la ve arriba', pedidaDesde: null, ultimaPedida: null, vueltaDesde: null, avisoLocal: false };
    }
    const pedida = tocaPedir() ? await pedir() : false;
    return { sent: true, confirmada: false, motivo: 'esperando que GitHub la vea arriba',
      pedidaDesde: null, ultimaPedida: pedida ? now : e.ultimaPedida, vueltaDesde: e.vueltaDesde, avisoLocal: false };
  }
  // Caída según el PC.
  if (next.alert === 'down') {
    const pedida = await pedir();
    return { sent: true, confirmada: false, motivo: pedida ? 'pedí a GitHub que la confirme desde fuera' : 'no pude pedirle a GitHub; reintento',
      pedidaDesde: now, ultimaPedida: pedida ? now : null, vueltaDesde: null, avisoLocal: false };
  }
  const desde = e.pedidaDesde ?? next.state.downSince ?? now;
  const corridas = await leerCorridas(desde - MARGEN_RELOJ_MS);
  const desdeQuePedi = (corridas ?? []).filter(r => r.creada >= desde - MARGEN_RELOJ_MS);
  const confirmada = desdeQuePedi.some(r => r.resultado === 'caida');
  const revisada = desdeQuePedi.some(r => r.resultado !== 'otro');
  const pedida = tocaPedir() ? await pedir() : false;
  let avisoLocal = e.avisoLocal;
  let motivo = confirmada ? 'GitHub la confirmó' : revisada ? 'GitHub la ve arriba: es del PC' : 'esperando a GitHub';
  if (!avisoLocal && !revisada && now - desde >= PLAZO_GITHUB_MS) {
    // Sin red del PC = ninguna sonda respondió Y tampoco llegó a GitHub. Si llegó a GitHub, tiene internet: avisa.
    if (sinRedDelPc(results) && corridas == null && !pedida) motivo = 'no responde nada y tampoco llego a GitHub: el PC está sin red, no aviso';
    else {
      avisoLocal = await avisar(downMessage(results, next.state.downSince, `monitor PC; GitHub no la revisó en ${PLAZO_GITHUB_MS / 60000} min`));
      motivo = 'GitHub no la revisó y el PC sí tiene red: aviso yo';
    }
  }
  return { sent: true, confirmada, motivo, pedidaDesde: desde, ultimaPedida: pedida ? now : e.ultimaPedida, vueltaDesde: null, avisoLocal };
}

function gh(args) {
  return execFileSync('gh', [...args, '--repo', REPO_GH], { stdio: 'pipe', windowsHide: true, timeout: GH_TIMEOUT_MS }).toString();
}

/** Pide una corrida de uptime.yml (workflow_dispatch). → true si GitHub la aceptó. */
function pedirConfirmacionAGitHub() {
  try {
    gh(['workflow', 'run', 'uptime.yml']);
    console.log('pedí a GitHub (uptime.yml) que mire prod desde fuera');
    return true;
  } catch (e) {
    console.log(`⚠ No pude pedirle a GitHub la confirmación (${(e.stderr?.toString() || e.message).trim().slice(0, 200)}).`);
    return false;
  }
}

/**
 * Pura. Resultado de una corrida terminada de uptime.yml, mirando su paso de chequeo (no solo la conclusión).
 * Límite: una corrida que vio prod arriba y no pudo enviar su «volvió» termina con el chequeo en failure (así la
 * siguiente lo reintenta) y aquí se lee 'caida'. Solo engaña si el PC empieza a ver otra caída en esa misma ventana.
 */
export function resultadoDeCorrida(conclusion, jobs) {
  if (conclusion === 'success') return 'arriba';
  if (conclusion !== 'failure') return 'otro';
  return pasoDelChequeoFallo(jobs) ? 'caida' : 'otro';
}

/** Pura. jobs de la API de GitHub (o de `gh run view --json jobs`): ¿falló el paso que chequea prod? */
export function pasoDelChequeoFallo(jobs) {
  return (jobs ?? []).some(j => (j?.steps ?? []).some(st => st?.name === PASO_CHEQUEO_GHA && st?.conclusion === 'failure'));
}

/**
 * Corridas terminadas de uptime.yml creadas desde `desde` → [{ creada, resultado }], o null si gh falló. Lee los pasos
 * (`gh run view`) de a lo más 2 en failure: con prod caída las 5 lo están, y 5 lecturas de hasta 15 s cada una
 * pasarían el límite de 2 min de la tarea. Las demás en failure quedan 'otro' (no cuentan como revisadas).
 */
function leerCorridasDeGitHub(desde, { pasos = true } = {}) {
  try {
    const runs = JSON.parse(gh(['run', 'list', '--workflow', 'uptime.yml', '--status', 'completed', '--limit', '5', '--json', 'databaseId,conclusion,createdAt']))
      .map(r => ({ ...r, creada: Date.parse(r.createdAt) }))
      .filter(r => r.creada >= desde);
    // gh las da de la más nueva a la más vieja. Se leen los pasos de hasta 2 fallidas, hasta encontrar una 'caida': una
    // fallida por checkout más nueva no debe tapar la confirmación anterior (el PC avisaría de nuevo).
    const resultados = new Map();
    for (const r of pasos ? runs.filter(x => x.conclusion === 'failure').slice(0, 2) : []) {
      let jobs = [];
      try { jobs = JSON.parse(gh(['run', 'view', String(r.databaseId), '--json', 'jobs'])).jobs; } catch { /* queda 'otro' */ }
      resultados.set(r, resultadoDeCorrida('failure', jobs));
      if (resultados.get(r) === 'caida') break;
    }
    return runs.map(r => ({ creada: r.creada, resultado: resultados.get(r) ?? resultadoDeCorrida(r.conclusion, []) }));
  } catch { return null; }
}

/**
 * Decisión del modo GitHub (pura). prev = conclusión de la última corrida terminada: 'success' | 'failure' |
 * 'desconocida' (falló y no se pudieron leer sus pasos). Desconocida se trata como «no avisada» si sigue caída (un aviso
 * de más, nunca silencio) y como «avisada» si volvió (un «volvió» de más): solo sale de una corrida en failure.
 */
export function ghaDecision({ ok, prev }) {
  if (!ok && prev !== 'failure') return { alert: 'down' };
  if (ok && (prev === 'failure' || prev === 'desconocida')) return { alert: 'up' };
  return { alert: null };
}

/** Código de salida del modo GitHub: la conclusión de la corrida = "caída avisada". */
export function ghaExitCode({ ok, alert, sent }) {
  if (alert === 'down') return sent ? 1 : 0; // no salió el aviso → verde → la próxima lo reintenta
  if (alert === 'up') return sent ? 0 : 1;   // no salió el "volvió" → rojo → la próxima lo reintenta
  return ok ? 0 : 1;
}

function stateFile() {
  const base = process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'GolfersPlus', 'monitor')
    : resolve(dirname(fileURLToPath(import.meta.url)), '../../.claude/monitor');
  return join(base, 'state.json');
}

function guardarEstado(file, obj) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(obj, null, 2));
    renameSync(tmp, file);
    return true;
  } catch (e) {
    console.log(`⚠ No pude guardar el estado (${e.message}).`);
    return false;
  }
}

export const TAREA_DIAGNOSTICO = 'GolfersPlus-Diagnostico';

/**
 * Diagnóstico automático (scripts/monitor/incidente.mjs): sesión de Claude de solo lectura que explica la causa y
 * la deja en Telegram y en la memoria. Corre como SU PROPIA tarea programada (TAREA_DIAGNOSTICO, límite 20 min,
 * registrada por scripts/setup-ceo-task.bat): un hijo de esta tarea moriría al límite de 2 min del monitor, que
 * Task Scheduler aplica a todo el árbol de procesos. Antes deja qué chequeo falló y qué decidió el auto-reinicio.
 */
function lanzarDiagnostico({ results, downSince, reinicio, arranqueS }) {
  try {
    const base = join(process.env.LOCALAPPDATA ?? join(homedir(), '.golfersplus'), 'GolfersPlus', 'incidentes');
    mkdirSync(base, { recursive: true });
    writeFileSync(join(base, 'ultimo-chequeo.json'), JSON.stringify({
      detectada: new Date().toISOString(),
      desde: downSince ? new Date(downSince).toISOString() : null,
      arranque_node_s: Math.round(arranqueS * 10) / 10, // > ARRANQUE_LENTO_S = el PC estaba saturado al chequear
      chequeos: results,
      reinicio,
    }, null, 2));
    execFileSync('schtasks', ['/Run', '/TN', TAREA_DIAGNOSTICO], { stdio: 'ignore', windowsHide: true, timeout: 15_000 });
    console.log('diagnóstico automático lanzado');
  } catch (e) {
    console.log(`⚠ No pude lanzar el diagnóstico automático (${e.message}). ¿Está registrada la tarea ${TAREA_DIAGNOSTICO}? (scripts/setup-ceo-task.bat)`);
  }
}

async function runLocal() {
  const arranqueS = process.uptime(); // antes de tocar la red: cuánto tardó el PC en darle CPU a node (normal < 1 s)
  const file = stateFile();
  let raw = {};
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch { /* primera corrida o archivo corrupto */ }
  const now = Date.now();
  const { ok, results } = await checkAll();
  const fiable = chequeoConfiable({ ok, arranqueS });
  if (!fiable.confiable) {
    // Ni estado ni alerta: esta corrida no existió. El respaldo de GitHub (uptime.yml) sigue mirando prod desde afuera.
    console.log(`${new Date(now).toISOString()} CHEQUEO NO CONFIABLE (${fiable.motivo}) ${results.map(r => `${r.name}=${r.detail}`).join(' | ')}`);
    return;
  }
  const next = nextState(raw, ok, now);
  // El PC no avisa solo: le pide a GitHub que confirme desde fuera (ver gestionarAviso).
  const aviso = await gestionarAviso({
    next, results, now, estado: raw, pedir: pedirConfirmacionAGitHub, leerCorridas: leerCorridasDeGitHub, avisar: texto => telegram(texto),
  });
  const sent = aviso.sent;
  const state = afterSend(next, sent);
  const base = {
    ...state, lastCheck: now, last: results, // ms: lo lee nextState para saber si el chequeo anterior fue reciente
    pedidaDesde: aviso.pedidaDesde, ultimaPedida: aviso.ultimaPedida, vueltaDesde: aviso.vueltaDesde, avisoLocal: aviso.avisoLocal,
    diagnosticoLanzado: state.down && raw?.diagnosticoLanzado === true,
  };
  // Se guarda ya: si Task Scheduler mata la corrida (límite 2 min) en el reinicio o el diagnóstico, lo de los avisos no se pierde.
  guardarEstado(file, { ...base, lastRestart: raw?.lastRestart ?? null, reinicios: raw?.reinicios ?? 0, escalado: raw?.escalado === true });
  // Auto-recuperación (ver debeReiniciar / aplicarReinicio). Los contadores son por caída: se reinician al volver.
  let rein = next.state.down
    ? { lastRestart: typeof raw?.lastRestart === 'number' ? raw.lastRestart : null, reinicios: Number.isInteger(raw?.reinicios) ? raw.reinicios : 0, escalado: raw?.escalado === true }
    : { lastRestart: typeof raw?.lastRestart === 'number' ? raw.lastRestart : null, reinicios: 0, escalado: false };
  let decision = null;
  let resultadoReinicio = null; // { ok, texto } de la Management API, si se intentó
  if (next.state.down) {
    decision = debeReiniciar({ down: true, results, apiDb: await apiSaludDb(), lastRestart: rein.lastRestart, reinicios: rein.reinicios, now });
    console.log(`auto-reinicio: ${decision.reiniciar ? 'SÍ' : 'no'} (${decision.motivo})`);
    rein = await aplicarReinicio({
      decision, estado: rein, now,
      guardar: r => guardarEstado(file, { ...base, ...r }),
      reiniciar: async () => (resultadoReinicio = await reiniciarBase()),
      avisar: texto => telegram(texto),
    });
  }
  // Diagnóstico (sesión de Claude que gasta cupo y escribe a Telegram) solo para una caída que alguien confirmó: GitHub
  // desde fuera o, si GitHub no respondía, el aviso del propio PC. Va DESPUÉS de decidir el reinicio: así sabe qué hizo el sistema.
  const diagnosticar = state.down && !base.diagnosticoLanzado && (aviso.avisoLocal || aviso.confirmada);
  if (diagnosticar) base.diagnosticoLanzado = true;
  guardarEstado(file, { ...base, ...rein });
  if (diagnosticar) lanzarDiagnostico({ results, downSince: next.state.downSince, arranqueS, reinicio: { pedido: decision?.reiniciar === true, motivo: decision?.motivo ?? null, ejecutado: resultadoReinicio?.ok === true, detalle: resultadoReinicio?.texto ?? null, intentos_en_esta_caida: rein.reinicios } });
  console.log(`${new Date(now).toISOString()} ${ok ? 'OK' : 'FALLA'} ${results.map(r => `${r.name}=${r.detail}`).join(' | ')}${next.alert ? ` → aviso ${next.alert}${sent ? '' : ' (NO salió; se reintenta)'}` : ''}${aviso.motivo ? ` [${aviso.motivo}]` : ''}`);
}

async function previousRunConclusion() {
  const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token, GITHUB_RUN_ID: runId, GITHUB_WORKFLOW_REF: wfRef } = process.env;
  const wfFile = (wfRef || '').split('@')[0].split('/').pop();
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${wfFile}/runs?status=completed&per_page=20`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`GitHub API ${r.status}`);
  return conclusionAnterior((await r.json()).workflow_runs || [], runId, async id => {
    const j = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${id}/jobs`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!j.ok) throw new Error(`GitHub API ${j.status}`);
    return (await j.json()).jobs || [];
  });
}

/**
 * Como pickPreviousConclusion, pero una corrida en failure solo cuenta como «caída avisada» si falló su paso de chequeo
 * (29-dic-2026): una que falló en el checkout o el setup de node no vio prod, y contarla como caída silenciaría el aviso
 * de la caída real siguiente. Si no se pueden leer sus pasos es 'desconocida' (ver ghaDecision): contarla como failure
 * silenciaría para siempre una caída cuya corrida anterior no pudo avisar (su Telegram falló y esta no lee sus pasos).
 */
export async function conclusionAnterior(runs, runId, leerJobs) {
  for (const x of runs) {
    if (String(x.id) === String(runId) || !['success', 'failure'].includes(x.conclusion)) continue;
    if (x.conclusion === 'success') return 'success';
    let jobs = null;
    try { jobs = await leerJobs(x.id); } catch { return 'desconocida'; }
    if (pasoDelChequeoFallo(jobs)) return 'failure';
  }
  return 'success';
}

/** Conclusión de la última corrida terminada que no soy yo; ignora canceladas y timeouts. Pura. */
export function pickPreviousConclusion(runs, runId) {
  return runs.find(x => String(x.id) !== String(runId) && ['success', 'failure'].includes(x.conclusion))?.conclusion ?? 'success';
}

async function runGha() {
  let { ok, results } = await checkAll();
  if (!ok) {
    console.log(`Primer chequeo falló (${results.filter(r => !r.ok).map(r => r.name).join(', ')}); repito en ${GHA_RETRY_MS / 1000} s para descartar un blip...`);
    await new Promise(r => setTimeout(r, GHA_RETRY_MS));
    ({ ok, results } = await checkAll());
  }
  console.log(results.map(r => `${r.ok ? 'OK   ' : 'FALLA'} ${r.name}: ${r.detail}`).join('\n'));
  let prev = 'success';
  try { prev = await previousRunConclusion(); } catch (e) { console.log(`::warning::No pude leer la corrida anterior (${e.message}); asumo que estaba arriba. Si estaba caída, el aviso de 'volvió' de esta corrida no va a salir.`); }
  const { alert } = ghaDecision({ ok, prev });
  let sent = true;
  if (alert === 'down') sent = await telegram(downMessage(results, null, 'monitor GitHub'));
  if (alert === 'up') sent = await telegram(upMessage(null, Date.now(), 'monitor GitHub'));
  if (!sent) console.log('::warning::El aviso de Telegram no salió; la próxima corrida lo reintenta.');
  // Caída vista sin aviso: el paso de chequeo sale verde (la próxima corrida reintenta el aviso) y un paso aparte deja la
  // corrida en failure, para que el monitor del PC no la lea como «arriba» y avise él (resultadoDeCorrida → 'otro').
  if (alert === 'down' && !sent && process.env.GITHUB_OUTPUT) {
    try { appendFileSync(process.env.GITHUB_OUTPUT, 'aviso_no_salio=true\n'); } catch { /* sin marca: el PC lo ve como arriba */ }
  }
  process.exitCode = ghaExitCode({ ok, alert, sent });
}

if (process.argv[1]?.endsWith('uptime.mjs')) {
  const i = process.argv.indexOf('--notify');
  const run = i > 0 ? () => telegram(process.argv[i + 1] || 'Aviso sin texto')
    : process.argv.includes('--gha') ? runGha : runLocal;
  // 200 ms antes de salir: en Windows, process.exit con fetch abiertos dispara UV_HANDLE_CLOSING.
  run().then(() => setTimeout(() => process.exit(process.exitCode ?? 0), 200));
}
