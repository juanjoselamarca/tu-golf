/**
 * Pruebas de día del scheduler v4: noches completas con un CLI de Claude falso,
 * un repo git temporal (con su "origin"), Task Scheduler y Telegram falsos, y
 * reloj inyectado. Nada toca el repo real, GitHub, Supabase ni Telegram.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createNightRunner, plazoDelIntento, enHorario } from '../night.mjs';
import { RESUME_TASK } from '../windows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FAKE_CLAUDE = resolve(HERE, 'fake-claude.mjs');
const H = 3600 * 1000;
const DAY = 24 * H;
const at = (d, h, m = 0) => new Date(2026, 9, d, h, m).getTime(); // hora local

const ENV_KEYS = ['PATH', 'CEO_CLAUDE_BIN', 'CEO_FAKE_SCENARIO', 'CEO_FAKE_WINDOWS', 'CEO_FAKE_TELEGRAM', 'CEO_WORKTREES_DIR', 'SUPABASE_ACCESS_TOKEN', 'NEXT_PUBLIC_SUPABASE_URL', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_ADMIN_CHAT_ID'];
let saved;
let T; // directorio temporal de la prueba
let clock;

function git(args, cwd) {
  return execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function setup(scenario) {
  T = mkdtempSync(resolve(tmpdir(), 'ceo-v4-'));
  const origin = resolve(T, 'origin.git');
  const repo = resolve(T, 'repo');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['clone', '-q', origin, repo], { stdio: ['ignore', 'pipe', 'pipe'] });
  writeFileSync(resolve(repo, 'README.md'), 'x');
  git(['checkout', '-q', '-b', 'main'], repo);
  git(['add', '.'], repo);
  git(['commit', '-qm', 'init'], repo);
  git(['push', '-q', 'origin', 'main'], repo);
  mkdirSync(resolve(repo, 'node_modules'));
  writeFileSync(resolve(repo, '.env.local'), 'SUPABASE_ACCESS_TOKEN=secreto\nNEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\nOTRA=1\n');

  const prompts = resolve(T, 'prompts');
  mkdirSync(prompts);
  for (const a of ['a1', 'a2', 'resumen-ceo']) writeFileSync(resolve(prompts, `${a}.md`), `AGENT=${a}\nRama {{BRANCH}} en {{WORKTREE_PATH}}\n`);
  writeFileSync(resolve(prompts, 'merge-rule.md'), 'regla merge');
  writeFileSync(resolve(prompts, 'night-rules.md'), 'reglas noche');

  const scenarioFile = resolve(T, 'scenario.json');
  writeFileSync(scenarioFile, JSON.stringify(scenario));
  writeFileSync(resolve(T, 'windows.json'), JSON.stringify({ tasks: {}, processes: [], alive: [] }));

  Object.assign(process.env, {
    CEO_CLAUDE_BIN: FAKE_CLAUDE,
    CEO_FAKE_SCENARIO: scenarioFile,
    CEO_FAKE_WINDOWS: resolve(T, 'windows.json'),
    CEO_FAKE_TELEGRAM: resolve(T, 'telegram.jsonl'),
    CEO_WORKTREES_DIR: resolve(T, 'wt'),
  });
  delete process.env.SUPABASE_ACCESS_TOKEN;
  // gh falso que siempre falla: el runner no le consulta nada a GitHub ni ensucia la salida.
  const bin = resolve(T, 'bin');
  mkdirSync(bin);
  writeFileSync(resolve(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  process.env.PATH = `${bin}${delimiter}${process.env.PATH}`;

  const stubScript = resolve(T, 'relaunch-stub.mjs');
  writeFileSync(stubScript, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(resolve(T, 'relaunched.txt'))}, process.argv.slice(2).join(' '));`);

  const runner = createNightRunner({
    repoRoot: repo,
    logsDir: resolve(T, 'logs'),
    locksDir: resolve(T, 'locks'),
    promptsDir: prompts,
    scriptPath: stubScript,
    focoPath: resolve(T, 'foco.json'),
    agents: [
      { name: 'a1', prefix: 'fix', timeout: 1, maxTurns: 10 },
      { name: 'a2', prefix: 'feat', timeout: 1, maxTurns: 10 },
      { name: 'resumen-ceo', prefix: null, timeout: 1, maxTurns: 5 },
    ],
    refreshAuth: async () => true,
    now: () => clock,
    cliRetryDelaysMs: [1, 1],
    sleep: async () => {},
  });
  return { runner, repo, scenarioFile };
}

const calls = () => {
  const f = `${process.env.CEO_FAKE_SCENARIO}.calls.jsonl`;
  return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
};
const night = () => {
  const active = JSON.parse(readFileSync(resolve(T, 'locks', 'active-night.json'), 'utf8'));
  return JSON.parse(readFileSync(resolve(T, 'logs', 'nights', `${active.nightId}.json`), 'utf8'));
};
const windows = () => JSON.parse(readFileSync(process.env.CEO_FAKE_WINDOWS, 'utf8'));
const telegram = () => existsSync(process.env.CEO_FAKE_TELEGRAM) ? readFileSync(process.env.CEO_FAKE_TELEGRAM, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const job = (key) => night().jobs.find(j => j.key === key);
// La noche corre de madrugada: el briefing y los avisos no urgentes salen a las 07:30.
const morning = async (runner, d = 2) => { clock = at(d, 7, 35); await runner.runNight(); };

// Cupo holgado sin ronda 2: semanal 0,55 a 6 días del reset → techo 0,60; 0,55 + 0,08 no cabe.
const probe = (o = {}) => ({ five: 0.1, seven: 0.55, fiveReset: at(2, 4), sevenReset: at(8, 11), ...o });

// Dentro de un hook de git (pre-push corre la suite) vienen GIT_DIR, GIT_INDEX_FILE, etc.:
// sin limpiarlos, los `git` de la prueba apuntarían al repo REAL en vez del temporal.
const GIT_ENV = () => Object.keys(process.env).filter(k => /^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX)$/.test(k));

beforeEach(() => {
  saved = Object.fromEntries([...ENV_KEYS, ...GIT_ENV()].map(k => [k, process.env[k]]));
  for (const k of GIT_ENV()) delete process.env[k];
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { rmSync(T, { recursive: true, force: true }); } catch { /* Windows a veces retiene archivos */ }
});

describe('scheduler v4 — noches simuladas', { timeout: 120000 }, () => {
  it('a) límite de 5 h a mitad: pausa, programa la retoma y la retoma continúa el MISMO trabajo', async () => {
    const reset = at(2, 1);
    const { runner } = setup({
      probe: probe({ fiveReset: reset }),
      agents: { a1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }, { kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] },
    });

    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:a1').status).toBe('paused_limit');
    expect(night().status).toBe('waiting');
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(reset + 3 * 60 * 1000).toISOString());
    expect(calls().map(c => c.agent)).toEqual(['a1']);
    const wtPath = job('r1:a1').wtPath;
    expect(existsSync(wtPath)).toBe(true); // se conserva para retomar

    clock = reset + 5 * 60 * 1000;
    await runner.runNight();
    await morning(runner);
    const c = calls();
    expect(c.map(x => x.agent)).toEqual(['a1', 'a1', 'a2', 'resumen-ceo']);
    expect(c[1]).toMatchObject({ retoma: true, cwd: expect.stringContaining('r1-a1') });
    expect(job('r1:a1').status).toBe('ok');
    expect(job('r1:a1').attempts).toHaveLength(2);
    expect(night().status).toBe('done');
    expect(night().summarySent).toBe(true);
    expect(existsSync(wtPath)).toBe(false); // terminado → worktree borrado
    expect(windows().tasks[RESUME_TASK]).toBeUndefined();
    // Logs por intento: nada se sobrescribe
    expect(existsSync(resolve(T, 'logs', `${night().nightId}-r1-a1-a1.log`))).toBe(true);
    expect(existsSync(resolve(T, 'logs', `${night().nightId}-r1-a1-a2.log`))).toBe(true);
  });

  it('b) dos pausas seguidas sin avance → atascado, sin tercer intento', async () => {
    const reset = at(2, 1);
    const { runner } = setup({
      probe: probe({ fiveReset: reset }),
      agents: { a1: [{ kind: 'limit_five', turns: 10, resetAt: reset }, { kind: 'limit_five', turns: 10, resetAt: reset + 5 * H }], a2: [{ kind: 'ok' }] },
    });
    clock = at(2, 0, 30);
    await runner.runNight();
    clock = reset + 5 * 60 * 1000;
    await runner.runNight();
    expect(job('r1:a1').status).toBe('stuck');
    // El cupo sigue agotado: la cola espera el próximo reset en vez de lanzar a2 contra un límite.
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a1']);
    expect(night().status).toBe('waiting');
    clock = reset + 5 * H + 5 * 60 * 1000;
    await runner.runNight();
    await morning(runner);
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a1', 'a2', 'resumen-ceo']);
    expect(job('r1:a1').attempts).toHaveLength(2); // atascado: sin tercer intento
    expect(night().notifications.some(n => /sin avanzar/.test(n.text))).toBe(true);
  });

  it('b2) el límite que corta al arrancar (1 turno) no cuenta como atasco', async () => {
    const r1 = at(2, 1);
    const r2 = at(2, 6);
    const { runner } = setup({
      probe: probe({ fiveReset: r1 }),
      agents: { a1: [{ kind: 'limit_five', turns: 1, resetAt: r1 }, { kind: 'limit_five', turns: 1, resetAt: r2 }, { kind: 'ok' }], a2: [{ kind: 'ok' }] },
    });
    clock = at(2, 0, 30); await runner.runNight();
    clock = r1 + 5 * 60 * 1000; await runner.runNight();
    expect(job('r1:a1').status).toBe('paused_limit');
    clock = r2 + 5 * 60 * 1000; await runner.runNight();
    expect(job('r1:a1').status).toBe('ok');
  });

  it('c) error real → nunca se reintenta y la cola sigue', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'real' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:a1').status).toBe('failed_real');
    expect(calls().filter(x => x.agent === 'a1')).toHaveLength(1);
    expect(job('r1:a2').status).toBe('ok');
    await morning(runner);
    expect(night().status).toBe('done');
  });

  it('d) semanal sobre el techo en el preflight → no corre nadie y avisa con la razón', async () => {
    const { runner } = setup({ probe: probe({ seven: 0.7 }), agents: {} });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(calls()).toHaveLength(0);
    expect(night().frozen).toBe(true);
    await morning(runner);
    const msgs = telegram().filter(m => m.method === 'sendMessage').map(m => m.text).join('\n');
    expect(msgs).toMatch(/semanal sobre el techo/);
    expect(msgs).toMatch(/se renueva/);
  });

  it('d2) mismo 70 % la noche antes de la renovación → sí corre', async () => {
    const { runner } = setup({ probe: probe({ seven: 0.7, sevenReset: at(3, 11) }), agents: { a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toContain('a1');
  });

  it('e) semanal agotado a mitad → se congela y la noche siguiente retoma lo pausado primero', async () => {
    const { runner } = setup({
      probe: probe(),
      agents: { a1: [{ kind: 'limit_seven', commit: true }, { kind: 'ok' }, { kind: 'ok' }], a2: [{ kind: 'ok' }] },
    });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:a1').status).toBe('paused_weekly');
    expect(job('r1:a2').status).toBe('pending');
    await morning(runner);
    expect(night().status).toBe('done');
    const firstNight = night().nightId;

    clock = at(3, 0, 30);
    await runner.runNight();
    const n2 = night();
    expect(n2.nightId).not.toBe(firstNight);
    const c = calls().filter(x => x.agent !== 'resumen-ceo'); // el briefing de la 1ª noche va entremedio
    expect(c[1]).toMatchObject({ agent: 'a1', retoma: true, carried: true });
    expect(n2.jobs.find(j => j.key === 'carry:r1:a1').status).toBe('ok');
  });

  it('f) preflight con 5 h agotado → espera al reset sin lanzar agentes', async () => {
    const reset = at(2, 4);
    const { runner } = setup({ probe: probe({ five: 1, status: 'rejected', fiveReset: reset }), agents: {} });
    clock = at(2, 0, 1);
    await runner.runNight();
    expect(calls()).toHaveLength(0);
    expect(night().status).toBe('waiting');
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(reset + 3 * 60 * 1000).toISOString());
  });

  it('g) dos noches a la vez → la segunda sale por el candado', async () => {
    const { runner } = setup({ probe: probe(), agents: {} });
    mkdirSync(resolve(T, 'locks'), { recursive: true });
    writeFileSync(resolve(T, 'locks', 'night.lock'), '424242');
    writeFileSync(process.env.CEO_FAKE_WINDOWS, JSON.stringify({ tasks: {}, processes: [], alive: [424242] }));
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(calls()).toHaveLength(0);
    expect(existsSync(resolve(T, 'locks', 'active-night.json'))).toBe(false);
  });

  it('h) watchdog: scheduler muerto con trabajo pendiente → relanza UNA vez; la segunda solo avisa', async () => {
    const reset = at(2, 1);
    const { runner } = setup({ probe: probe({ fiveReset: reset }), agents: { a1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    // Simula que la tarea de retoma se perdió y el proceso no está.
    writeFileSync(process.env.CEO_FAKE_WINDOWS, JSON.stringify({ tasks: {}, processes: [], alive: [] }));
    clock = at(2, 1, 30);
    await runner.runWatchdog();
    await new Promise(r => setTimeout(r, 1500));
    expect(readFileSync(resolve(T, 'relaunched.txt'), 'utf8')).toBe('--night');
    expect(night().watchdogRelaunches).toBe(1);
    rmSync(resolve(T, 'relaunched.txt'));
    await runner.runWatchdog();
    await new Promise(r => setTimeout(r, 1000));
    expect(existsSync(resolve(T, 'relaunched.txt'))).toBe(false);
    expect(night().notifications.some(n => n.kind === 'p0' && /no lo relanzo/.test(n.text))).toBe(true);
  });

  it('h2) watchdog mata sesiones de agente huérfanas pero no las interactivas', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    writeFileSync(process.env.CEO_FAKE_WINDOWS, JSON.stringify({
      tasks: {}, alive: [],
      processes: [
        { pid: 111, kind: 'headless', cmd: 'claude.exe -p x --output-format stream-json --dangerously-skip-permissions' },
        { pid: 222, kind: 'interactive', cmd: 'claude.exe --dangerously-skip-permissions' },
      ],
    }));
    await runner.runWatchdog();
    expect(windows().killed).toEqual([111]);
  });

  it('i) PAUSE → ni la noche ni el watchdog hacen nada', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'ok' }] } });
    mkdirSync(resolve(T, 'locks'), { recursive: true });
    writeFileSync(resolve(T, 'locks', 'PAUSE'), '');
    clock = at(2, 0, 30);
    await runner.runNight();
    await runner.runWatchdog();
    expect(calls()).toHaveLength(0);
    expect(existsSync(resolve(T, 'relaunched.txt'))).toBe(false);
  });

  it('j) Telegram caído: el aviso queda pendiente y el watchdog lo reenvía', async () => {
    const { runner } = setup({ probe: probe({ seven: 0.7 }), agents: {} });
    delete process.env.CEO_FAKE_TELEGRAM;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_ADMIN_CHAT_ID;
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(night().notifications.some(n => !n.sent && /semanal/.test(n.text))).toBe(true);
    process.env.CEO_FAKE_TELEGRAM = resolve(T, 'telegram.jsonl');
    clock = at(2, 7, 35);
    await runner.runWatchdog();
    expect(night().notifications.every(n => n.sent)).toBe(true);
    expect(telegram().some(m => /semanal/.test(m.text))).toBe(true);
  });

  it('k) violación en caliente (--no-verify) → sesión detenida, sin reintento, alerta P0', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'noverify' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    const t0 = Date.now();
    await runner.runNight();
    expect(job('r1:a1').status).toBe('failed_real');
    expect(job('r1:a1').attempts[0].violation).toBe('no-verify');
    expect(Date.now() - t0).toBeLessThan(4500 + 15000); // no esperó al "result" del falso (5 s) para a1... con margen de git
    expect(telegram().some(m => /no-verify/.test(m.text) && m.disable_notification === false)).toBe(true);
  });

  it('l) cola terminada de madrugada → el briefing sale a las 07:30, no a las 3 am', async () => {
    const { runner } = setup({ probe: probe({ fiveReset: at(2, 5) }), agents: { a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    clock = at(2, 3);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a2']);
    expect(night()).toMatchObject({ status: 'waiting', summaryOnly: true });
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(at(2, 7, 30)).toISOString());
    clock = at(2, 7, 31);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a2', 'resumen-ceo']);
    expect(night().status).toBe('done');
  });

  it('m) los agentes no reciben el token de Supabase y el .env.local de su worktree va filtrado', async () => {
    const reset = at(2, 1);
    const { runner } = setup({ probe: probe({ fiveReset: reset }), agents: { a1: [{ kind: 'limit_five', turns: 10, resetAt: reset }] } });
    process.env.SUPABASE_ACCESS_TOKEN = 'secreto';
    clock = at(2, 0, 30);
    await runner.runNight();
    const c = calls()[0];
    expect(c.hasAccessToken).toBe(false);
    const env = readFileSync(resolve(job('r1:a1').wtPath, '.env.local'), 'utf8');
    expect(env).not.toMatch(/SUPABASE_ACCESS_TOKEN/);
    expect(env).toMatch(/OTRA=1/);
  });

  it('n) nunca hay segunda ronda, aunque sobre cupo semanal (decisión 15-oct)', async () => {
    const { runner } = setup({ probe: probe({ seven: 0.3, sevenReset: at(3, 11) }), agents: {} });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(night().jobs.map(j => j.key)).toEqual(['r1:a1', 'r1:a2']);
  });

  it('o) error real con commits sin subir → la rama se sube a origin antes de borrar el worktree', async () => {
    const { runner, repo } = setup({ probe: probe(), agents: { a1: [{ kind: 'real', commit: true }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    const branch = job('r1:a1').branch;
    expect(git(['ls-remote', '--heads', 'origin', branch], repo)).toContain(branch);
    expect(night().notifications.some(n => n.text.includes(branch))).toBe(true);
  });

  it('p) watchdog: la retoma programada no ocurrió (vencida >10 min) → relanza', async () => {
    const reset = at(2, 1);
    const { runner } = setup({ probe: probe({ fiveReset: reset }), agents: { a1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(windows().tasks[RESUME_TASK]).toBeDefined(); // la tarea existe pero no disparó
    clock = reset + 30 * 60 * 1000;
    await runner.runWatchdog();
    await new Promise(r => setTimeout(r, 1500));
    expect(readFileSync(resolve(T, 'relaunched.txt'), 'utf8')).toBe('--night');
  });

  it('q) retoma con el directorio del worktree perdido pero la rama viva → recupera la rama', async () => {
    const reset = at(2, 1);
    const { runner, repo } = setup({ probe: probe({ fiveReset: reset }), agents: { a1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }, { kind: 'ok' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    const { wtPath, branch } = job('r1:a1');
    const head = git(['rev-parse', branch], repo);
    // Quitar el enlace de node_modules sin seguirlo (junction en Windows, symlink en el CI Linux).
    const nm = resolve(wtPath, 'node_modules');
    try { unlinkSync(nm); } catch { rmdirSync(nm); }
    rmSync(wtPath, { recursive: true, force: true });
    clock = reset + 5 * 60 * 1000;
    await runner.runNight();
    const c = calls();
    expect(c[1]).toMatchObject({ agent: 'a1', retoma: true });
    // Discrimina: el intento 2 corrió sobre la rama recuperada (con el commit del
    // intento 1), no sobre una rama nueva desde origin/main.
    // Al terminar "ok" la rama local se borra, pero el rescate la sube a origin con todo.
    git(['fetch', '-q', 'origin', branch], repo);
    expect(git(['log', '--format=%s', 'FETCH_HEAD'], repo)).toContain('avance 0');
    expect(git(['merge-base', '--is-ancestor', head, 'FETCH_HEAD'], repo)).toBe('');
    expect(job('r1:a1').status).toBe('ok');
  });

  it('r) cada agente recibe su presupuesto: bloque en el prompt, hook por --settings y archivo de estado', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'ok', costUsd: 10 }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    const [c1, c2] = calls();
    expect(c1).toMatchObject({ agent: 'a1', budgetPrompt: true });
    expect(c1.budgetFile).toMatch(/\.budget\.json$/);
    const settings = JSON.parse(readFileSync(c1.settings, 'utf8'));
    expect(settings.hooks.PostToolUse[0].hooks[0].command).toMatch(/budget-hook\.mjs/);
    // El pozo se reparte: a1 gastó US$10 de ~52,5 → a2 recibe lo que queda.
    expect(c2.budgetPrompt).toBe(true);
    expect(night().budget.spentUsd).toBeCloseTo(10, 5);
    expect(job('r1:a1').attempts[0].usd).toBe(10);
  });

  it('s) vueltas en círculo → aviso, después corte; sin reintento y la cola sigue', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'loop' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    const t0 = Date.now();
    await runner.runNight();
    expect(job('r1:a1').status).toBe('cut');
    expect(calls().filter(x => x.agent === 'a1')).toHaveLength(1);
    expect(job('r1:a2').status).toBe('ok');
    expect(Date.now() - t0).toBeLessThan(4500 + 15000); // cortado antes del "result" del falso
    expect(night().notifications.some(n => /vueltas en círculo/.test(n.text))).toBe(true);
  });

  it('t) gasto sobre el tope duro → corte por presupuesto', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'spend' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:a1').status).toBe('cut');
    expect(night().notifications.some(n => /tope de presupuesto/.test(n.text))).toBe(true);
  });

  it('t2) stderr intercalado a mitad de una línea de stdout no le esconde el gasto al medidor', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'spend_split' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:a1').status).toBe('cut');
  });

  it('u) pozo de la noche agotado → no arranca el agente siguiente', async () => {
    const { runner } = setup({ probe: probe(), agents: { a1: [{ kind: 'ok', costUsd: 51.5 }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    await morning(runner);
    expect(calls().map(x => x.agent)).toEqual(['a1', 'resumen-ceo']);
    expect(job('r1:a2').status).toBe('pending');
  });

  it('v) el cupo se renueva después de las 07:30 → no se programa esa retoma: el briefing sale a las 07:30', async () => {
    const reset = at(2, 7, 40);
    const { runner } = setup({
      probe: probe({ fiveReset: reset }),
      agents: { a1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }, { kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] },
    });
    clock = at(2, 6);
    await runner.runNight();
    expect(night()).toMatchObject({ status: 'waiting', summaryOnly: true });
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(at(2, 7, 30)).toISOString());
    clock = at(2, 7, 31);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['a1', 'resumen-ceo']);
    expect(job('r1:a1').status).toBe('paused_limit'); // se retoma la noche siguiente
    expect(night().status).toBe('done');
  });

  it('w) el CLI no responde un par de veces al partir → reintenta en el mismo proceso y la noche corre', async () => {
    const { runner } = setup({ probe: probe(), probeFails: 2, agents: { a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    clock = at(2, 0, 2);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a2']);
    expect(telegram().some(m => /no respondió/.test(JSON.stringify(m)))).toBe(false);
  });

  it('x) noche del 22-nov: el CLI sigue mudo tras los reintentos → se reprograma en 30 min, no se pierde la noche', async () => {
    // 3 lecturas por proceso (1 + 2 reintentos): la 1ª corrida falla entera, la retoma ya responde.
    const { runner } = setup({ probe: probe(), probeFails: 3, agents: { a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    clock = at(2, 0, 2);
    await runner.runNight();
    expect(calls()).toEqual([]);
    expect(night()).toMatchObject({ status: 'waiting', cliReschedules: 1 });
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(at(2, 0, 32)).toISOString());
    expect(telegram().some(m => /no respondió/.test(JSON.stringify(m)))).toBe(false);

    clock = at(2, 0, 32);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a2']);
    expect(night().cliReschedules).toBe(0);
  });

  it('y) el CLI no responde en toda la noche → tras los reintentos avisa P0 una vez y no programa más', async () => {
    const { runner } = setup({ probe: probe(), probeFails: 999, agents: { a1: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    clock = at(2, 0, 2);
    for (let i = 0; i < 5; i++) {
      await runner.runNight();
      clock += 30 * 60 * 1000;
    }
    expect(calls()).toEqual([]);
    expect(night().cliReschedules).toBe(5);
    const p0 = night().notifications.filter(n => n.kind === 'p0');
    expect(p0).toHaveLength(1);
    expect(p0[0].text).toContain('en 5 intentos a lo largo de la noche');
  });

  // ─── Noche de misión (config/foco-nocturno.json → noches) ───
  const conMision = (extra = {}) => {
    writeFileSync(resolve(T, 'prompts', 'm1.md'), 'AGENT=m1\nTermina antes de las {{HORA_LIMITE}}\n');
    writeFileSync(resolve(T, 'foco.json'), JSON.stringify({
      desde: '2026-10-02', hasta: '2026-10-02', titulo: 'Misión', instrucciones: ['x'],
      noches: { '2026-10-02': { pozoSemanal: 0.3, finHora: '10:30', agentes: [{ name: 'm1', prefix: 'feat', timeout: 1, maxTurns: 10 }], ...extra } },
    }));
  };

  it('z) misión: reemplaza la cola y el pozo solo esa noche; la siguiente vuelve a lo normal', async () => {
    const { runner } = setup({ probe: probe({ fiveReset: at(2, 13) }), agents: { m1: [{ kind: 'ok' }], a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }, { kind: 'ok' }] } });
    conMision();
    clock = at(2, 9); // 09:00: una noche normal ya no empezaría trabajo
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['m1', 'resumen-ceo']);
    const pozoMision = night().budget.poolUsd;
    expect(night().status).toBe('done');
    clock = at(3, 0, 30);
    await runner.runNight();
    expect(night().nightId).toBe('2026-10-03');
    expect(night().mision).toBeUndefined();
    expect(night().jobs.map(j => j.agent)).toEqual(['a1', 'a2']);
    expect(night().budget.poolUsd / night().budget.usdPerPct).toBeCloseTo(5);
    expect(pozoMision / night().budget.usdPerPct).toBeCloseTo(30);
  });

  it('z2) misión: después de su hora tope no empieza trabajo', async () => {
    const { runner } = setup({ probe: probe({ fiveReset: at(2, 13) }), agents: { m1: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    conMision();
    clock = at(2, 10, 31);
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['resumen-ceo']);
  });

  it('z3) misión a medias → no se arrastra a la noche siguiente y su avance queda en origin', async () => {
    const reset = at(2, 12);
    const { runner, repo } = setup({ probe: probe({ fiveReset: reset }), agents: { m1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }], a1: [{ kind: 'ok' }], a2: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }, { kind: 'ok' }] } });
    conMision();
    clock = at(2, 8);
    await runner.runNight();
    const branch = job('r1:m1').branch;
    expect(job('r1:m1').status).toBe('paused_limit');
    clock = at(3, 0, 30);
    await runner.runNight();
    expect(night().jobs.map(j => j.agent)).toEqual(['a1', 'a2']);
    expect(git(['ls-remote', '--heads', 'origin', branch], repo)).toContain(branch);
  });

  it('z4) plazos: las etapas previas reservan 90 min para la última, nadie pasa del tope y la misión no revive de tarde', () => {
    const etapa = { name: 'm1', prefix: 'feat', timeout: 180 };
    const ultima = { name: 'm2', prefix: 'fix', timeout: 180 };
    const n = { nightId: '2026-10-02', mision: { finHora: '10:30', agentes: [etapa, ultima] } };
    expect(plazoDelIntento(n, etapa, at(2, 8))).toBe(H);
    expect(plazoDelIntento(n, ultima, at(2, 9, 30))).toBe(H);
    expect(plazoDelIntento(n, etapa, at(2, 0, 30))).toBe(3 * H);
    expect(plazoDelIntento(n, { prefix: null, timeout: 30 }, at(2, 10, 45))).toBe(H / 2);
    expect(plazoDelIntento({ nightId: '2026-10-02' }, etapa, at(2, 9, 30))).toBe(3 * H);
    expect([at(2, 10, 29), at(2, 10, 31), at(2, 21)].map(ms => enHorario(n, ms))).toEqual([true, false, false]);
    expect([at(2, 7, 29), at(2, 8), at(2, 21)].map(ms => enHorario({ nightId: '2026-10-02' }, ms))).toEqual([true, false, true]);
  });

  it('z5) sin red al cambiar de noche: los commits de la misión no se borran y se avisa', async () => {
    const reset = at(2, 12);
    const { runner, repo } = setup({ probe: probe({ fiveReset: reset }), agents: { m1: [{ kind: 'limit_five', turns: 10, commit: true, resetAt: reset }], 'resumen-ceo': [{ kind: 'ok' }, { kind: 'ok' }] } });
    conMision();
    clock = at(2, 8);
    await runner.runNight();
    const { wtPath } = job('r1:m1');
    git(['remote', 'set-url', 'origin', resolve(T, 'no-existe.git')], repo);
    clock = at(3, 0, 30);
    await runner.runNight();
    expect(git(['log', '-1', '--format=%s'], wtPath)).toContain('avance');
    expect(night().nightId).toBe('2026-10-03');
    expect(night().notifications.some(x => x.kind === 'p0' && x.text.includes(wtPath))).toBe(true);
  });

  it('z6) el agente termina y el push de rescate falla → el worktree con sus commits no se borra', async () => {
    const { runner, repo } = setup({ probe: probe({ fiveReset: at(2, 5) }), agents: { a1: [{ kind: 'ok', commit: true }], a2: [{ kind: 'ok' }] } });
    git(['remote', 'set-url', '--push', 'origin', resolve(T, 'no-existe.git')], repo);
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(git(['log', '-1', '--format=%s'], job('r1:a1').wtPath)).toContain('avance');
    expect(night().notifications.some(x => x.kind === 'p0' && /no pude subir/.test(x.text))).toBe(true);
    expect(calls().map(x => x.agent)).toEqual(['a1', 'a2']);
  });

  it('z7) el agente subió sus cambios en otra rama → se limpia sin avisos', async () => {
    const { runner } = setup({ probe: probe({ fiveReset: at(2, 5) }), agents: { a1: [{ kind: 'ok', commit: true, otraRama: 'subida' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:a1').status).toBe('ok');
    expect(existsSync(job('r1:a1').wtPath)).toBe(false);
    expect(night().notifications.filter(x => /commits/.test(x.text))).toEqual([]);
  });

  it('z8) quedó en otra rama sin subir y la suya ya avanzó → se rescata en una rama aparte', async () => {
    const { runner, repo } = setup({ probe: probe({ fiveReset: at(2, 5) }), agents: { a1: [{ kind: 'ok', commit: true, otraRama: 'local' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    const rescate = git(['ls-remote', '--heads', 'origin'], repo).split('\n').find(l => l.includes('-rescate-'));
    expect(rescate).toBeTruthy();
    expect(git(['log', '-1', '--format=%s', rescate.split('\t')[0]], repo)).toBe('segundo cambio');
    expect(existsSync(job('r1:a1').wtPath)).toBe(false);
    expect(night().notifications.some(x => x.kind === 'p0')).toBe(false);
  });

  it('z9) dejó su rama con commits sin subir y terminó en otra ya subida → la rama local se conserva', async () => {
    const { runner, repo } = setup({ probe: probe({ fiveReset: at(2, 5) }), agents: { a1: [{ kind: 'ok', commit: true, otraRama: 'abandona' }], a2: [{ kind: 'ok' }] } });
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(git(['log', '-1', '--format=%s', job('r1:a1').branch], repo)).toContain('avance');
  });

  it('z10) misión: semanal sobre el techo al partir y se renueva antes de la hora tope → espera y corre', async () => {
    const renueva = at(2, 9);
    const { runner } = setup({ probe: probe({ seven: 0.99, sevenReset: renueva, fiveReset: at(2, 13) }), agents: { m1: [{ kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] } });
    conMision();
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(calls()).toHaveLength(0);
    expect(night().status).toBe('waiting');
    expect(night().frozen).toBeUndefined();
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(renueva + 3 * 60 * 1000).toISOString());

    clock = renueva + 5 * 60 * 1000;
    await runner.runNight();
    expect(calls().map(x => x.agent)).toEqual(['m1', 'resumen-ceo']);
    expect(job('r1:m1').status).toBe('ok');
  });

  it('z11) misión: semanal agotado a mitad y se renueva antes de la hora tope → retoma el MISMO trabajo', async () => {
    const renueva = at(2, 9);
    const { runner } = setup({
      probe: probe({ sevenReset: renueva, fiveReset: at(2, 13) }),
      agents: { m1: [{ kind: 'limit_seven', commit: true }, { kind: 'ok' }], 'resumen-ceo': [{ kind: 'ok' }] },
    });
    conMision();
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(job('r1:m1').status).toBe('paused_limit');
    expect(night().status).toBe('waiting');
    expect(windows().tasks[RESUME_TASK].at).toBe(new Date(renueva + 3 * 60 * 1000).toISOString());

    clock = renueva + 5 * 60 * 1000;
    await runner.runNight();
    const c = calls();
    expect(c.map(x => x.agent)).toEqual(['m1', 'm1', 'resumen-ceo']);
    expect(c[1]).toMatchObject({ retoma: true, cwd: expect.stringContaining('r1-m1') });
    expect(job('r1:m1').status).toBe('ok');
  });

  it('z12) misión: el semanal se renueva después de la hora tope → se congela como una noche normal', async () => {
    const { runner } = setup({ probe: probe({ seven: 0.99, sevenReset: at(2, 12), fiveReset: at(2, 13) }), agents: { m1: [{ kind: 'ok' }] } });
    conMision();
    clock = at(2, 0, 30);
    await runner.runNight();
    expect(calls()).toHaveLength(0);
    expect(night().frozen).toBe(true);
    // Solo queda programado el briefing de las 07:30, no una retoma a la renovación del semanal.
    expect(windows().tasks[RESUME_TASK]?.at).not.toBe(new Date(at(2, 12, 3)).toISOString());
    expect(job('r1:m1').status).toBe('pending');
  });
});
