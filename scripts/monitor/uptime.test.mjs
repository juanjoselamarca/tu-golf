import { describe, it, expect } from 'vitest';
import {
  nextState, downMessage, upMessage, FAILS_TO_ALERT, sanitizeState, afterSend, ghaDecision, ghaExitCode, pickPreviousConclusion,
  debeReiniciar, aplicarReinicio, RESTART_COOLDOWN_MS, MAX_REINICIOS_POR_CAIDA, ESTADOS_EN_TRANSICION, resultadoDeSondeo,
  STALE_CHECK_MS, ultimoChequeo, chequeoConfiable, gestionarAviso, sinRedDelPc, REDISPARO_MS, PLAZO_GITHUB_MS, MARGEN_RELOJ_MS, PASO_CHEQUEO_GHA, resultadoDeCorrida, pasoDelChequeoFallo,
  conclusionAnterior } from './uptime.mjs';
import { readFileSync } from 'node:fs';

const T0 = Date.parse('2026-10-02T22:35:00Z'); // 19:35 Chile
const MIN = 60_000;

describe('monitor de caídas — máquina de estados', () => {
  it('un chequeo fallido aislado NO alerta (blip)', () => {
    const r = nextState({}, false, T0);
    expect(r.alert).toBeNull();
    expect(nextState(r.state, true, T0 + 5 * MIN).alert).toBeNull();
  });
  it(`${FAILS_TO_ALERT} fallas seguidas → alerta de caída una sola vez, con la hora de la primera falla`, () => {
    let s = nextState({}, false, T0).state;
    const r = nextState(s, false, T0 + 5 * MIN);
    expect(r.alert).toBe('down');
    expect(r.state.downSince).toBe(T0);
    s = r.state;
    expect(nextState(s, false, T0 + 10 * MIN).alert).toBeNull(); // no repite
  });
  it('al volver avisa "volvió" con la duración, y el estado se reinicia', () => {
    let s = nextState({}, false, T0).state;
    s = nextState(s, false, T0 + 5 * MIN).state;
    const r = nextState(s, true, T0 + 260 * MIN);
    expect(r.alert).toBe('up');
    expect(r.downSince).toBe(T0);
    expect(r.state).toEqual({ fails: 0, down: false, downSince: null, firstFail: null });
    expect(upMessage(r.downSince, T0 + 260 * MIN, 'monitor PC')).toContain('~260 min');
  });
  it('el mensaje de caída dice qué falló y desde cuándo (hora de Chile)', () => {
    const msg = downMessage([
      { name: 'web', ok: true, detail: '200 en 230 ms' },
      { name: 'db', ok: false, detail: 'sin respuesta en 15 s' },
    ], T0, 'monitor PC');
    expect(msg).toContain('desde 19:35');
    expect(msg).toContain('❌ db: sin respuesta en 15 s');
    expect(msg).toContain('✅ web');
    expect(msg).toContain('Runbook');
  });
});

describe('monitor — estado corrupto, reintento de aviso y modo GitHub', () => {

  it('estado corrupto no silencia la alerta', () => {
    expect(sanitizeState({ fails: NaN, down: 'false', downSince: 'x' })).toEqual({ fails: 0, down: false, downSince: null, firstFail: null });
    let s = nextState({ fails: 'x', down: 'true' }, false, T0).state;
    expect(nextState(s, false, T0 + 5 * MIN).alert).toBe('down');
  });

  it('si el aviso de caída no salió (Telegram caído), se reintenta en el próximo chequeo', () => {
    let s = nextState({}, false, T0).state;
    const n = nextState(s, false, T0 + 5 * MIN);
    s = afterSend(n, false);
    expect(nextState(s, false, T0 + 10 * MIN).alert).toBe('down');
  });

  it('si el "volvió" no salió, se reintenta', () => {
    let s = nextState({}, false, T0).state;
    s = nextState(s, false, T0 + 5 * MIN).state;
    const n = nextState(s, true, T0 + 20 * MIN);
    s = afterSend(n, false);
    expect(nextState(s, true, T0 + 25 * MIN).alert).toBe('up');
  });

  it('GitHub: avisa en cambios, la conclusión significa "caída avisada"', () => {
    expect(ghaDecision({ ok: false, prev: 'success' }).alert).toBe('down');
    expect(ghaDecision({ ok: false, prev: 'failure' }).alert).toBeNull();
    expect(ghaDecision({ ok: true, prev: 'failure' }).alert).toBe('up');
    expect(ghaDecision({ ok: true, prev: 'success' }).alert).toBeNull();
    expect(ghaExitCode({ ok: false, alert: 'down', sent: true })).toBe(1);
    expect(ghaExitCode({ ok: false, alert: 'down', sent: false })).toBe(0); // reintenta
    expect(ghaExitCode({ ok: true, alert: 'up', sent: false })).toBe(1);    // reintenta el "volvió"
    expect(ghaExitCode({ ok: false, alert: null, sent: true })).toBe(1);
  });
});

describe('modo GitHub — conclusión de la corrida anterior', () => {
  it('ignora canceladas, timeouts y la corrida propia', () => {
    const runs = [
      { id: 9, conclusion: 'success' }, // yo
      { id: 8, conclusion: 'cancelled' },
      { id: 7, conclusion: 'timed_out' },
      { id: 6, conclusion: 'failure' },
      { id: 5, conclusion: 'success' },
    ];
    expect(pickPreviousConclusion(runs, 9)).toBe('failure');
  });
  it('sin historial → se asume arriba', () => {
    expect(pickPreviousConclusion([], 1)).toBe('success');
  });
});

describe('monitor de caídas — auto-reinicio (03-oct)', () => {
  // status 0 = timeout/red; ≥500 = base colgada; 4xx = la base responde.
  const r = (web, db, auth) => [
    { name: 'web', ok: web === 200, status: web, detail: '' },
    { name: 'db', ok: db === 200, status: db, detail: '' },
    { name: 'auth', ok: auth === 200, status: auth, detail: '' },
  ];
  const base = { down: true, results: r(200, 0, 504), apiDb: { healthy: false, status: 'UNHEALTHY' }, lastRestart: null, reinicios: 0, now: T0 };
  it('base colgada confirmada, web arriba, Supabase confirma que no está sana → reinicia', () => {
    expect(debeReiniciar(base).reiniciar).toBe(true);
  });
  it('si no puede confirmar con la API de Supabase NO reinicia a ciegas (corte parcial de red del PC)', () => {
    expect(debeReiniciar({ ...base, apiDb: null }).reiniciar).toBe(false);
  });
  it('sin caída confirmada no reinicia (un blip no basta)', () => {
    expect(debeReiniciar({ ...base, down: false }).reiniciar).toBe(false);
  });
  it('4xx no es base colgada (RLS, key vencida): no reinicia', () => {
    const d = debeReiniciar({ ...base, results: r(200, 401, 200) });
    expect(d.reiniciar).toBe(false);
    expect(d.motivo).toMatch(/4xx/);
  });
  it('si la web tampoco responde no reinicia: probable falta de internet del PC', () => {
    expect(debeReiniciar({ ...base, results: r(0, 0, 0) }).reiniciar).toBe(false);
  });
  it('si solo falla la web (Vercel) no reinicia la base', () => {
    expect(debeReiniciar({ ...base, results: r(503, 200, 200) }).reiniciar).toBe(false);
  });
  it('si Supabase dice sana, o ya la está levantando, no reinicia', () => {
    expect(debeReiniciar({ ...base, apiDb: { healthy: true, status: 'ACTIVE_HEALTHY' } }).reiniciar).toBe(false);
    for (const st of ESTADOS_EN_TRANSICION) expect(debeReiniciar({ ...base, apiDb: { healthy: false, status: st } }).reiniciar).toBe(false);
  });
  it('máximo un reinicio por hora', () => {
    expect(debeReiniciar({ ...base, lastRestart: T0 - 30 * MIN }).reiniciar).toBe(false);
    expect(debeReiniciar({ ...base, lastRestart: T0 - RESTART_COOLDOWN_MS }).reiniciar).toBe(true);
  });
  it('dentro de la gracia tras un reinicio no escala ni reinicia (la base está levantando)', () => {
    const d = debeReiniciar({ ...base, reinicios: MAX_REINICIOS_POR_CAIDA, lastRestart: T0 - 5 * MIN });
    expect(d.motivo).toMatch(/esperando/);
    expect(d.reiniciar).toBe(false);
    expect(d.escalar).toBeUndefined();
  });
  it(`tras ${MAX_REINICIOS_POR_CAIDA} reinicios en la misma caída escala a manual en vez de seguir`, () => {
    const d = debeReiniciar({ ...base, reinicios: MAX_REINICIOS_POR_CAIDA, lastRestart: T0 - 2 * RESTART_COOLDOWN_MS });
    expect(d).toMatchObject({ reiniciar: false, escalar: true });
  });
});

describe('monitor de caídas — aplicarReinicio (orden y avisos)', () => {
  const deps = (guardarOk, reiniciarRes) => {
    const orden = [];
    return {
      orden,
      guardar: () => { orden.push('guardar'); return guardarOk; },
      reiniciar: async () => { orden.push('reiniciar'); return reiniciarRes; },
      avisar: async t => { orden.push(`avisar:${[...t][0]}`); return true; },
    };
  };
  const estado = { lastRestart: null, reinicios: 0, escalado: false };
  it('guarda el estado ANTES de reiniciar y avisa que reinició', async () => {
    const d = deps(true, { ok: true, texto: 'HTTP 200' });
    const r = await aplicarReinicio({ decision: { reiniciar: true }, estado, now: T0, ...d });
    expect(d.orden).toEqual(['guardar', 'reiniciar', 'avisar:🔧']);
    expect(r).toEqual({ lastRestart: T0, reinicios: 1, escalado: false });
  });
  it('si no puede guardar el estado NO reinicia (evita reinicios en cadena) y pide acción manual', async () => {
    const d = deps(false, { ok: true, texto: '' });
    const r = await aplicarReinicio({ decision: { reiniciar: true }, estado, now: T0, ...d });
    expect(d.orden).toEqual(['guardar', 'avisar:⚠']);
    expect(r.lastRestart).toBeNull();
  });
  it('si el reinicio falla avisa que NO pudo (no dice "la reinicié")', async () => {
    const d = deps(true, { ok: false, texto: 'HTTP 401' });
    const r = await aplicarReinicio({ decision: { reiniciar: true }, estado, now: T0, ...d });
    expect(d.orden).toEqual(['guardar', 'reiniciar', 'avisar:❌']);
    expect(r.lastRestart).toBe(T0);
  });
  it('si el aviso de escalar no sale, se reintenta en el próximo chequeo', async () => {
    const d = deps(true, { ok: true, texto: '' });
    d.avisar = async () => false;
    const r = await aplicarReinicio({ decision: { reiniciar: false, escalar: true }, estado: { ...estado, reinicios: 2 }, now: T0, ...d });
    expect(r.escalado).toBe(false);
  });
  it('escalar avisa una sola vez', async () => {
    const d = deps(true, { ok: true, texto: '' });
    const r1 = await aplicarReinicio({ decision: { reiniciar: false, escalar: true }, estado: { ...estado, reinicios: 2 }, now: T0, ...d });
    const r2 = await aplicarReinicio({ decision: { reiniciar: false, escalar: true }, estado: r1, now: T0 + 5 * MIN, ...d });
    expect(d.orden.filter(x => x.startsWith('avisar'))).toHaveLength(1);
    expect(r2.escalado).toBe(true);
  });
});

describe('monitor — desafío anti-bots de Vercel (09-oct)', () => {
  const h = (o) => new Headers(o);
  it('403 con x-vercel-mitigated: challenge NO es caída', () => {
    const r = resultadoDeSondeo('web', 403, h({ 'x-vercel-mitigated': 'challenge' }), 260);
    expect(r.ok).toBe(true);
    expect(r.desafio).toBe(true);
  });
  it('un 403 sin el header de Vercel sigue siendo falla', () => {
    expect(resultadoDeSondeo('web', 403, h({}), 260).ok).toBe(false);
  });
  it('5xx sigue siendo falla aunque traiga el header', () => {
    expect(resultadoDeSondeo('web', 503, h({ 'x-vercel-mitigated': 'challenge' }), 260).ok).toBe(false);
  });
  it('200 sigue ok', () => {
    expect(resultadoDeSondeo('web', 200, h({}), 100).ok).toBe(true);
  });
});

// 20-oct-2026: el PC estuvo saturado 13 h, el monitor quedó ciego y una falla de las 12:11Z se sumó a otra de las
// 17:16Z → "CAÍDA de 310 min" falsa (prod sirvió todo el día). Dos defensas: una falla vieja no es "seguida" y una
// falla medida desde un PC saturado no es evidencia.
describe('monitor — falsa caída del 20-oct (monitor ciego)', () => {
  const conUltimo = (state, t) => ({ ...state, lastCheck: t });
  it('una falla de hace 305 min no se suma a la nueva: vuelve a ser la primera', () => {
    const s = conUltimo(nextState({}, false, T0).state, T0);
    const r = nextState(s, false, T0 + 305 * MIN);
    expect(r.alert).toBeNull();
    expect(r.state).toMatchObject({ fails: 1, down: false, firstFail: T0 + 305 * MIN });
  });
  it('dos fallas con 5 min de diferencia siguen avisando (comportamiento normal intacto)', () => {
    const s = conUltimo(nextState({}, false, T0).state, T0);
    expect(nextState(s, false, T0 + 5 * MIN).alert).toBe('down');
  });
  it('en el límite exacto todavía cuenta; un ms después, no', () => {
    const s = conUltimo(nextState({}, false, T0).state, T0);
    expect(nextState(s, false, T0 + STALE_CHECK_MS).alert).toBe('down');
    expect(nextState(s, false, T0 + STALE_CHECK_MS + 1).alert).toBeNull();
  });
  it('lastCheck en ISO (estado guardado antes del 22-oct) se entiende igual; basura = sin dato', () => {
    const s = conUltimo(nextState({}, false, T0).state, new Date(T0).toISOString());
    expect(nextState(s, false, T0 + 305 * MIN).alert).toBeNull();
    expect(ultimoChequeo({ lastCheck: T0 })).toBe(T0);
    expect(ultimoChequeo({ lastCheck: 'basura' })).toBeNull();
    expect(ultimoChequeo({})).toBeNull();
  });
  it('una caída YA avisada no se olvida por un chequeo tardío: sigue down hasta un OK', () => {
    let s = conUltimo(nextState({}, false, T0).state, T0);
    s = conUltimo(nextState(s, false, T0 + 5 * MIN).state, T0 + 5 * MIN);
    expect(s.down).toBe(true);
    const r = nextState(s, false, T0 + 400 * MIN);
    expect(r.alert).toBeNull();
    expect(r.state.down).toBe(true);
    expect(r.state.downSince).toBe(T0);
    expect(nextState(conUltimo(r.state, T0 + 400 * MIN), true, T0 + 405 * MIN)).toMatchObject({ alert: 'up', downSince: T0 });
  });
});

describe('monitor — chequeo desde un PC saturado', () => {
  it('falla con node lento (87 s en arrancar) no es evidencia: no cuenta', () => {
    const r = chequeoConfiable({ ok: false, arranqueS: 87 });
    expect(r.confiable).toBe(false);
    expect(r.motivo).toMatch(/87 s/);
  });
  it('falla con arranque normal sí cuenta', () => {
    expect(chequeoConfiable({ ok: false, arranqueS: 0.4 }).confiable).toBe(true);
  });
  it('un OK cuenta siempre, aunque el PC esté lento', () => {
    expect(chequeoConfiable({ ok: true, arranqueS: 103 }).confiable).toBe(true);
  });
  it('arranque no medible no silencia la alerta', () => {
    expect(chequeoConfiable({ ok: false, arranqueS: undefined }).confiable).toBe(true);
    expect(chequeoConfiable({ ok: false, arranqueS: NaN }).confiable).toBe(true);
  });
});

describe('monitor del PC — GitHub confirma desde fuera antes de avisar (29-dic-2026)', () => {
  const T1 = T0 + 5 * MIN; // el PC confirma la caída (2.º chequeo fallido)
  const caida = nextState({ fails: 1, lastCheck: T0, firstFail: T0 }, false, T1);
  const sigue = t => nextState(caida.state, false, t);
  const soloWeb = [
    { name: 'web', ok: false, status: 0, detail: 'sin respuesta en 15 s' },
    { name: 'db', ok: true, status: 200, detail: '200' },
    { name: 'auth', ok: true, status: 200, detail: '200' },
  ];
  const todoSinRed = soloWeb.map(r => ({ ...r, ok: false, status: 0, detail: 'fetch failed' }));
  const deps = ({ pide = true, sale = true, corridas = [] } = {}) => {
    const ll = { pedidas: 0, lecturas: 0, avisos: [] };
    return {
      ll,
      pedir: async () => { ll.pedidas++; return pide; },
      leerCorridas: async () => { ll.lecturas++; return corridas; },
      avisar: async t => { ll.avisos.push(t); return sale; },
    };
  };
  const tras = (estado, d, t, next = sigue(t), results = soloWeb) => gestionarAviso({ next, results, now: t, estado, ...d });

  it('28-dic 20:26Z (solo la web, PC saturado): el PC NO avisa, le pide a GitHub', async () => {
    expect(caida.alert).toBe('down');
    const d = deps();
    const r = await gestionarAviso({ next: caida, results: soloWeb, now: T1, estado: {}, ...d });
    expect(d.ll.pedidas).toBe(1);
    expect(d.ll.avisos).toEqual([]);
    expect(r).toMatchObject({ sent: true, pedidaDesde: T1, ultimaPedida: T1, avisoLocal: false });
  });
  it('GitHub la ve arriba: no avisa nadie aunque el PC la siga viendo caída', async () => {
    const d = deps({ corridas: [{ creada: T1 + MIN, resultado: 'arriba' }] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS + MIN);
    expect(d.ll.avisos).toEqual([]);
    expect(r.confirmada).toBe(false);
  });
  it('GitHub la confirmó: el PC no avisa (avisa GitHub) y queda confirmada para el diagnóstico', async () => {
    const d = deps({ corridas: [{ creada: T1 + MIN, resultado: 'caida' }] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + 5 * MIN);
    expect(d.ll.avisos).toEqual([]);
    expect(r.confirmada).toBe(true);
  });
  it('P1: GitHub aceptó la corrida pero no la corrió (cola atrasada) → a los PLAZO_GITHUB_MS avisa el PC', async () => {
    const d = deps({ corridas: [] });
    const antes = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS - MIN);
    expect(d.ll.avisos).toEqual([]);
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS);
    expect(d.ll.avisos).toHaveLength(1);
    expect(d.ll.avisos[0]).toContain('GitHub no la revisó');
    expect(r.avisoLocal).toBe(true);
    expect(antes.avisoLocal).toBe(false);
  });
  it('una corrida que falló en el checkout (resultado «otro») no cuenta como revisada', async () => {
    const d = deps({ corridas: [{ creada: T1 + MIN, resultado: 'otro' }] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS);
    expect(r.avisoLocal).toBe(true);
    expect(r.confirmada).toBe(false);
  });
  it('una corrida anterior a la pedida (más allá del margen de reloj) no cuenta', async () => {
    const d = deps({ corridas: [{ creada: T1 - MARGEN_RELOJ_MS - MIN, resultado: 'arriba' }] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS);
    expect(r.avisoLocal).toBe(true);
  });
  it('gh no responde (null): pasado el plazo avisa el PC si tiene red', async () => {
    const d = deps({ pide: false, corridas: null });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: null }, d, T1 + PLAZO_GITHUB_MS);
    expect(r.avisoLocal).toBe(true);
  });
  it('P1 reloj: el reloj del PC adelantado — una corrida creada 30 s «antes» de la pedida cuenta como revisada', async () => {
    const d = deps({ corridas: [{ creada: T1 - 30_000, resultado: 'arriba' }] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS);
    expect(d.ll.avisos).toEqual([]);
    expect(r.motivo).toContain('es del PC');
    const vieja = deps({ corridas: [{ creada: T1 - MARGEN_RELOJ_MS - 1, resultado: 'arriba' }] });
    expect((await tras({ pedidaDesde: T1, ultimaPedida: T1 }, vieja, T1 + PLAZO_GITHUB_MS)).avisoLocal).toBe(true);
  });
  it('nada responde pero el PC SÍ llega a GitHub (Vercel y Supabase caídos, Actions atrasado) → avisa el PC', async () => {
    const d = deps({ corridas: [] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS, sigue(T1 + PLAZO_GITHUB_MS), todoSinRed);
    expect(d.ll.avisos).toHaveLength(1);
    expect(r.avisoLocal).toBe(true);
  });
  it('28-dic 15:50Z (nada responde) y GitHub sin respuesta: es el PC sin red → no avisa nunca', async () => {
    const d = deps({ pide: false, corridas: null });
    const r1 = await gestionarAviso({ next: caida, results: todoSinRed, now: T1, estado: {}, ...d });
    const r2 = await tras(r1, d, T1 + PLAZO_GITHUB_MS + 5 * MIN, sigue(T1 + PLAZO_GITHUB_MS + 5 * MIN), todoSinRed);
    expect(d.ll.avisos).toEqual([]);
    expect(r2.avisoLocal).toBe(false);
  });
  it('el aviso del PC no se repite; si su Telegram falló, se reintenta', async () => {
    const d = deps({ sale: false });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + PLAZO_GITHUB_MS);
    expect(r.avisoLocal).toBe(false);
    const d2 = deps();
    const r2 = await tras(r, d2, T1 + PLAZO_GITHUB_MS + 5 * MIN);
    expect(d2.ll.avisos).toHaveLength(1);
    const d3 = deps();
    await tras(r2, d3, T1 + PLAZO_GITHUB_MS + 10 * MIN);
    expect(d3.ll.avisos).toEqual([]);
  });
  it('sigue caída: vuelve a pedir a GitHub cada REDISPARO_MS', async () => {
    const d = deps({ corridas: [{ creada: T1 + MIN, resultado: 'arriba' }] });
    const r = await tras({ pedidaDesde: T1, ultimaPedida: T1 }, d, T1 + 10 * MIN);
    expect(d.ll.pedidas).toBe(0);
    expect(r.ultimaPedida).toBe(T1);
    const r2 = await tras(r, d, T1 + REDISPARO_MS);
    expect(d.ll.pedidas).toBe(1);
    expect(r2.ultimaPedida).toBe(T1 + REDISPARO_MS);
  });
  it('vuelve: pide a GitHub y sigue pidiendo hasta ver una corrida arriba posterior (P1 del «volvió»)', async () => {
    const T2 = T1 + 30 * MIN;
    const vuelta = nextState(caida.state, true, T2);
    expect(vuelta.alert).toBe('up');
    const d = deps();
    const r = await gestionarAviso({ next: vuelta, results: soloWeb, now: T2, estado: { pedidaDesde: T1 }, ...d });
    expect(d.ll.avisos).toEqual([]);
    expect(r).toMatchObject({ sent: true, vueltaDesde: T2, ultimaPedida: T2 });
    const arriba = nextState(vuelta.state, true, T2 + 5 * MIN);
    // GitHub todavía la vio caída (Supabase levantando): sigue pendiente y re-pide a los 15 min
    const dCaida = deps({ corridas: [{ creada: T2 + MIN, resultado: 'caida' }] });
    const r2 = await gestionarAviso({ next: arriba, results: soloWeb, now: T2 + 5 * MIN, estado: r, ...dCaida });
    expect(r2.vueltaDesde).toBe(T2);
    expect(dCaida.ll.pedidas).toBe(0);
    const r3 = await gestionarAviso({ next: arriba, results: soloWeb, now: T2 + REDISPARO_MS, estado: r2, ...dCaida });
    expect(dCaida.ll.pedidas).toBe(1);
    const dOk = deps({ corridas: [{ creada: T2 + REDISPARO_MS + MIN, resultado: 'arriba' }] });
    const r4 = await gestionarAviso({ next: arriba, results: soloWeb, now: T2 + REDISPARO_MS + 5 * MIN, estado: r3, ...dOk });
    expect(r4.vueltaDesde).toBeNull();
    const dNada = deps();
    await gestionarAviso({ next: arriba, results: soloWeb, now: T2 + REDISPARO_MS + 10 * MIN, estado: r4, ...dNada });
    expect(dNada.ll.lecturas + dNada.ll.pedidas).toBe(0); // en régimen normal no se llama a GitHub
  });
  it('vuelve y la caída la avisó el PC: el PC avisa que volvió; si no sale, afterSend lo reintenta', async () => {
    const vuelta = nextState(caida.state, true, T1 + 30 * MIN);
    const d = deps({ sale: false });
    const r = await gestionarAviso({ next: vuelta, results: soloWeb, now: T1 + 30 * MIN, estado: { avisoLocal: true }, ...d });
    expect(d.ll.avisos[0]).toContain('volvió');
    expect(r).toMatchObject({ sent: false, avisoLocal: true });
    expect(afterSend(vuelta, r.sent).down).toBe(true);
    // el 'up' se repite en el chequeo siguiente: reintenta el Telegram, pero no pide a GitHub antes de REDISPARO_MS
    const d2 = deps();
    const r2 = await gestionarAviso({ next: vuelta, results: soloWeb, now: T1 + 35 * MIN, estado: { ...r, ultimaPedida: T1 + 30 * MIN }, ...d2 });
    expect(d2.ll.avisos).toHaveLength(1);
    expect(d2.ll.pedidas).toBe(0);
    expect(r2.vueltaDesde).toBe(T1 + 30 * MIN);
  });
  it('al volver pide a GitHub aunque haya pedido hace poco durante la caída', async () => {
    const vuelta = nextState(caida.state, true, T1 + 8 * MIN);
    const d = deps();
    const r = await gestionarAviso({ next: vuelta, results: soloWeb, now: T1 + 8 * MIN, estado: { pedidaDesde: T1, ultimaPedida: T1 + 5 * MIN }, ...d });
    expect(d.ll.pedidas).toBe(1);
    expect(r.ultimaPedida).toBe(T1 + 8 * MIN);
  });
  it('sinRedDelPc: solo cuando ninguna sonda respondió nada', () => {
    expect(sinRedDelPc(todoSinRed)).toBe(true);
    expect(sinRedDelPc(soloWeb)).toBe(false);
    expect(sinRedDelPc(soloWeb.map(r => ({ ...r, ok: false, status: 503 })))).toBe(false);
    expect(sinRedDelPc([])).toBe(false);
  });
});

describe('modo GitHub — una falla de infraestructura no es una caída avisada (29-dic-2026)', () => {
  const pasos = conclusion => [{ steps: [{ name: 'Checkout', conclusion: 'success' }, { name: PASO_CHEQUEO_GHA, conclusion }] }];
  it('el nombre del paso es el de uptime.yml', () => {
    const yml = readFileSync('.github/workflows/uptime.yml', 'utf8').split(/\r?\n/).map(l => l.trim());
    expect(yml).toContain(`- name: ${PASO_CHEQUEO_GHA}`);
  });
  it('resultadoDeCorrida mira el paso del chequeo', () => {
    expect(resultadoDeCorrida('success', [])).toBe('arriba');
    expect(resultadoDeCorrida('failure', pasos('failure'))).toBe('caida');
    expect(resultadoDeCorrida('failure', [{ steps: [{ name: 'Checkout', conclusion: 'failure' }, { name: PASO_CHEQUEO_GHA, conclusion: 'skipped' }] }])).toBe('otro');
    expect(resultadoDeCorrida('cancelled', [])).toBe('otro');
    expect(pasoDelChequeoFallo(null)).toBe(false);
  });
  it('conclusionAnterior salta la corrida que falló en el checkout y mira la anterior', async () => {
    const runs = [{ id: 9, conclusion: 'failure' }, { id: 8, conclusion: 'failure' }, { id: 7, conclusion: 'success' }];
    const jobs = { 9: [{ steps: [{ name: 'Checkout', conclusion: 'failure' }] }], 8: pasos('failure') };
    expect(await conclusionAnterior(runs, 10, async id => jobs[id])).toBe('failure');
    expect(await conclusionAnterior(runs.filter(r => r.id !== 8), 10, async id => jobs[id])).toBe('success');
    expect(await conclusionAnterior([{ id: 10, conclusion: 'failure' }], 10, async () => pasos('failure'))).toBe('success'); // yo mismo no cuento
    expect(await conclusionAnterior([{ id: 9, conclusion: 'failure' }], 10, async () => { throw new Error('API') })).toBe('desconocida');
  });
  it('P1: aviso de caída sin enviar + no se pueden leer sus pasos → la siguiente re-avisa (nunca silencio)', async () => {
    const prev = await conclusionAnterior([{ id: 9, conclusion: 'failure' }, { id: 8, conclusion: 'success' }], 10, async () => { throw new Error('timeout') });
    expect(ghaDecision({ ok: false, prev }).alert).toBe('down');
    expect(ghaDecision({ ok: true, prev }).alert).toBe('up'); // un «volvió» de más antes que callar
  });
  it('aviso de caída sin enviar (chequeo verde, paso aparte rojo): la siguiente corrida reintenta el aviso', async () => {
    const sinEnviar = [{ steps: [{ name: PASO_CHEQUEO_GHA, conclusion: 'success' }, { name: 'Aviso de caída sin enviar', conclusion: 'failure' }] }];
    const prev = await conclusionAnterior([{ id: 9, conclusion: 'failure' }, { id: 8, conclusion: 'success' }], 10, async () => sinEnviar);
    expect(prev).toBe('success');
    expect(ghaDecision({ ok: false, prev }).alert).toBe('down');
    expect(resultadoDeCorrida('failure', sinEnviar)).toBe('otro'); // el PC no la cuenta como revisada
  });
});
