/**
 * scripts/ceo/night.mjs — orquestación de la noche (v4).
 *
 * "Trabaja hasta que se acabe el cupo y después retoma" (Juanjo, 30-sep-2026):
 *   - Una cola persistente por noche (state.mjs). Cada proceso hace lo que puede y sale.
 *   - Límite de 5 h → el trabajo queda en pausa, se registra una tarea de Windows
 *     con WakeToRun para el reset y el proceso termina. La tarea relanza `--night`.
 *   - Límite semanal / techo dinámico → la cola se congela; la noche siguiente retoma
 *     lo pausado antes de empezar trabajo nuevo.
 *   - Error real o timeout → nunca se reintenta.
 *   - Presupuesto (Fase 1, 15-oct): pozo fijo por noche repartido entre los agentes que faltan,
 *     medidor en vivo + aviso al agente + detector de bucles (budget.mjs, loops.mjs). Sin 2ª ronda.
 *   - Noche de misión (config/foco-nocturno.json → noches): cola, pozo y hora tope propios, solo esa fecha.
 *   - No se empieza trabajo nuevo fuera de 20:00–07:30 (NIGHT_END). El briefing no sale antes de las 07:30.
 *
 * Plan: docs/superpowers/plans/2026-10-01-scheduler-nocturno-v4.md
 */

import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { leerFoco, bloqueFoco, misionDe } from './foco-temporal.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import {
  probeQuota, decideStart, weeklyBlock, mergeQuota, measuredDailyUse, resumeTimeFor,
  windowExhausted, freshQuota, DEFAULT_DAILY_USE, pct, weeklyPaceAlert,
} from './quota.mjs';
import { classifyAttempt, scanViolations } from './failure.mjs';
import {
  createNight, carryOver, nextJob, applyAttempt, freezeWeekly,
  notify, summarizeJobs, loadJson, saveJson, TERMINAL, RUNNABLE, MAX_WAITS_PER_NIGHT,
} from './state.mjs';
import {
  scheduleResume, clearResume, resumeScheduledAt, listClaudeCli, killTree,
  acquirePidLock, releasePidLock, lockHolder,
} from './windows.mjs';
import { ensureWorktree, headFingerprint, removeWorktree, rescueBranch, perderiaCommits, envParaClaude } from './worktree.mjs';
import { runClaude, claudeBin, claudeVersion, versionLt } from './runner.mjs';
import { sendNew, editIfChanged, flushNotifications } from './telegram.mjs';
import { createCoverage } from './coverage.mjs';
import { createSafety } from './safety.mjs';
import {
  agentBudget, nightPoolUsd, readCalibration, appendCalibration, budgetPromptBlock,
} from './budget.mjs';

const NIGHT_MAX_AGE_MS = 22 * 60 * 60 * 1000;
const QUIET_UNTIL = { h: 7, m: 30 };
const NIGHT_END = QUIET_UNTIL;                 // después de esto no se empieza trabajo nuevo (decisión 15-oct)
const BUDGET_HOOK = resolve(dirname(fileURLToPath(import.meta.url)), 'budget-hook.mjs');
// Primera versión del CLI con `unifiedWindows` (cupo exacto). Más vieja = cupo estimado.
const MIN_CLI = '2.1.286';
const MAX_ATTEMPTS_PER_JOB = 8;
const OWNER_CMD = 'ceo-autonomo';              // identifica al proceso dueño del candado (PID reciclado)
const RESUME_OVERDUE_MS = 10 * 60 * 1000;      // retoma que no disparó → la noche está muerta
// El CLI no responde al partir (20 y 22-nov-2026: el PC sale de la espera moderna a las 00:00 y auth,
// versión y cupo agotan su tiempo). Antes se rendía al primer intento y la noche entera se perdía.
// Ahora reintenta dentro del proceso y, si sigue mudo, se reprograma en vez de abandonar.
const CLI_RETRY_DELAYS_MS = [30_000, 90_000, 180_000];
const CLI_RESCHEDULE_MS = 30 * 60 * 1000;
const MAX_CLI_RESCHEDULES = 4;
const START_MS = Date.now();

export function makeClock() {
  const base = process.env.CEO_NOW ? Number(process.env.CEO_NOW) : null;
  return () => (base ? base + (Date.now() - START_MS) : Date.now());
}

export function localDate(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** ¿Ya pasó la hora desde la que se puede notificar sin despertar a Juanjo? */
export function quietPassed(ms) {
  const d = new Date(ms);
  return d.getHours() > QUIET_UNTIL.h || (d.getHours() === QUIET_UNTIL.h && d.getMinutes() >= QUIET_UNTIL.m)
    || d.getHours() >= 20; // de 20:00 a 23:59 Juanjo está despierto
}

/** ¿Se puede empezar un trabajo nuevo? De 20:00 a 07:29 (la noche de los agentes). */
export function inNightWindow(ms) {
  const d = new Date(ms);
  return d.getHours() >= 20 || d.getHours() < NIGHT_END.h || (d.getHours() === NIGHT_END.h && d.getMinutes() < NIGHT_END.m);
}

// Al final de una misión se guarda este tiempo para su última etapa (verificar y entregar), y una etapa
// intermedia no parte si le queda menos que MISION_MINIMO_MS.
const MISION_RESERVA_MS = 90 * 60 * 1000;
const MISION_MINIMO_MS = 15 * 60 * 1000;

/** Instante tope de una noche de misión: su finHora del día del nightId. null = noche normal. */
export function topeDeMision(night) {
  if (!night?.mision) return null;
  const [h, m] = night.mision.finHora.split(':').map(Number);
  const [y, mes, d] = night.nightId.split('-').map(Number);
  return new Date(y, mes - 1, d, h, m).getTime();
}

/** ¿Se puede empezar trabajo a esa hora? Una misión termina en su tope y no revive esa tarde. */
export function enHorario(night, ms) {
  const tope = topeDeMision(night);
  return tope == null ? inNightWindow(ms) : ms < tope;
}

/** Tiempo que queda para un agente de la misión (las etapas previas dejan la reserva de la última). Infinity = sin tope. */
export function restanteDeMision(night, cfg, ms) {
  const tope = topeDeMision(night);
  if (tope == null || !cfg.prefix) return Infinity; // el resumen corre después de la hora tope
  const esLaUltima = night.mision.agentes.at(-1).name === cfg.name;
  return tope - (esLaUltima ? 0 : MISION_RESERVA_MS) - ms;
}

/** Plazo de un intento: el del agente, sin pasar de lo que queda de la misión (mínimo 5 min para commitear). */
export function plazoDelIntento(night, cfg, ms) {
  return Math.min(cfg.timeout * 60 * 1000, Math.max(5 * 60 * 1000, restanteDeMision(night, cfg, ms)));
}

/** Próximo instante con quietPassed (para programar el briefing). */
export function nextQuietEnd(ms) {
  if (quietPassed(ms)) return ms;
  const d = new Date(ms);
  d.setHours(QUIET_UNTIL.h, QUIET_UNTIL.m, 0, 0);
  return d.getTime();
}

export function createNightRunner(ctx) {
  const { repoRoot, logsDir, locksDir, promptsDir, scriptPath, agents, refreshAuth, focoPath } = ctx;
  const now = ctx.now || makeClock();
  const cliRetryDelays = ctx.cliRetryDelaysMs ?? CLI_RETRY_DELAYS_MS;
  const sleep = ctx.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const nightsDir = resolve(logsDir, 'nights');
  const activeFile = resolve(locksDir, 'active-night.json');
  const nightLock = resolve(locksDir, 'night.lock');
  const pauseFile = resolve(locksDir, 'PAUSE');
  const historyFile = resolve(logsDir, 'quota-history.jsonl');
  const calibrationFile = resolve(logsDir, 'budget-calibration.jsonl');
  const nightFile = id => resolve(nightsDir, `${id}.json`);
  const workAgents = agents.filter(a => a.prefix);
  const coverage = createCoverage({ promptsDir, logsDir, log });
  const { safetyCheck } = createSafety({ repoRoot, log, now });

  function log(msg) {
    const line = `[${new Date(now()).toLocaleTimeString('es-CL')}] ${msg}`;
    console.log(line);
    mkdirSync(logsDir, { recursive: true });
    appendFileSync(resolve(logsDir, `${localDate(now())}-scheduler.log`), line + '\n');
  }

  const rutaFoco = focoPath ?? resolve(repoRoot, 'config/foco-nocturno.json');
  /** Configuración de un agente: la de la misión de esa noche o la de siempre. */
  const cfgDe = (night, nombre) => night.mision?.agentes.find(a => a.name === nombre) ?? agents.find(a => a.name === nombre);

  const save = night => saveJson(nightFile(night.nightId), night);

  function recordQuota(q, source) {
    if (!q?.seen) return;
    appendFileSync(historyFile, JSON.stringify({ at: new Date(now()).toISOString(), source, five: q.five, seven: q.seven, estimated: q.estimated }) + '\n');
  }

  function dailyUse() {
    try {
      const hist = readFileSync(historyFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
      return measuredDailyUse(hist) ?? DEFAULT_DAILY_USE;
    } catch { return DEFAULT_DAILY_USE; }
  }

  // ─── Apertura de la noche ──────────────────────────────────────────────────

  /** Cierra un trabajo que no se va a retomar: sube sus commits y borra el worktree solo si nada se pierde. */
  function soltarTrabajo(night, j) {
    if (j.wtPath && existsSync(j.wtPath)) {
      const wt = { repoRoot, wtPath: j.wtPath, branch: j.branch };
      const rama = rescueBranch(wt);
      if (perderiaCommits(wt)) {
        notify(night, `⚠️ ${j.agent} terminó en "${j.status}" y no pude subir sus commits. No borré nada: siguen en ${j.wtPath}.`, { now: now(), kind: 'p0' });
        return;
      }
      if (rama) notify(night, `💾 ${j.agent} terminó en "${j.status}" con commits sin subir; los guardé en la rama ${rama}.`, { now: now() });
      removeWorktree(wt);
    }
    if (!TERMINAL.has(j.status)) j.status = 'expired';
  }

  function openNight() {
    const active = loadJson(activeFile);
    const prev = active ? loadJson(nightFile(active.nightId)) : null;
    // Una misión solo se retoma el mismo día: después parte una noche normal.
    const misionVencida = prev?.mision && localDate(now()) !== prev.nightId;
    if (prev && !misionVencida && prev.status !== 'done' && now() - Date.parse(prev.startedAt) < NIGHT_MAX_AGE_MS) {
      prev.status = 'running';
      log(`Retomando la noche ${prev.nightId}.`);
      return prev;
    }

    let carried = [];
    if (prev?.mision && !prev.carriedInto) {
      // La misión es de una sola noche: lo que quedó a medias no se arrastra; sus commits quedan en la rama.
      for (const j of prev.jobs) soltarTrabajo(prev, j);
    } else if (prev && !prev.carriedInto) {
      const co = carryOver(prev);
      carried = co.carried;
      for (const j of co.expired) {
        soltarTrabajo(prev, j);
        log(`Trabajo ${j.key} descartado: ${j.carriedNights} noches en pausa.`);
      }
      if (co.expired.length) notify(prev, `Se descartaron ${co.expired.length} trabajo(s) pausados por más de 3 noches: ${co.expired.map(j => j.agent).join(', ')}.`, { now: now() });
    }

    let nightId = localDate(now());
    for (let i = 2; existsSync(nightFile(nightId)); i++) nightId = `${localDate(now())}-${i}`;
    if (prev) {
      prev.carriedInto = nightId;
      prev.status = 'done';
      save(prev);
    }
    const mision = misionDe(leerFoco(rutaFoco, log), nightId, log);
    const night = createNight({ nightId, agents: (mision?.agentes ?? workAgents).map(a => a.name), now: now(), carried });
    if (mision) {
      night.mision = mision; // queda en el estado: una retoma sigue la misma misión aunque el archivo cambie
      log(`Noche de misión: ${mision.agentes.map(a => a.name).join(' → ')} · pozo ${pct(mision.pozoSemanal)} del semanal · hasta las ${mision.finHora}.`);
    }
    const cal = readCalibration(calibrationFile);
    night.budget = { poolUsd: nightPoolUsd(cal.usdPerPct, mision?.pozoSemanal), spentUsd: 0, usdPerPct: cal.usdPerPct, correction: cal.correction, sevenStart: null };
    // Avisos de la noche anterior que no alcanzaron a salir
    if (prev) night.notifications.push(...prev.notifications.filter(n => !n.sent));
    save(night);
    saveJson(activeFile, { nightId });
    log(`Noche ${nightId} abierta: ${night.jobs.length} trabajo(s)${carried.length ? `, ${carried.length} retomado(s) de ${prev.nightId}` : ''}.`);
    return night;
  }

  // ─── Mensaje de estado (uno por noche, editado en silencio) ────────────────

  function statusText(night) {
    const icon = { cut: '✂️', ok: '✅', running: '🔄', pending: '⏳', paused_limit: '⏸️', paused_weekly: '🧊', failed_real: '❌', timeout: '⏱️', stuck: '🪨', expired: '🗑️' };
    const lines = [`🤖 CEO Autónomo — noche ${night.nightId}`];
    for (const j of night.jobs) {
      const n = j.attempts.length;
      lines.push(`${icon[j.status] || '•'} r${j.round} ${j.agent} — ${j.status}${n > 1 ? ` (${n} intentos)` : ''}${j.carriedFrom ? ` [retomado de ${j.carriedFrom}]` : ''}`);
    }
    if (night.status === 'waiting' && night.resumeAt) lines.push(`\n⏸️ En pausa por cupo. Retoma ${new Date(night.resumeAt).toLocaleString('es-CL')}.`);
    if (night.status === 'frozen_weekly') lines.push('\n🧊 Cola congelada por el límite semanal.');
    if (night.budget) lines.push(`\nPresupuesto: US$${night.budget.spentUsd.toFixed(0)} de US$${night.budget.poolUsd.toFixed(0)}`);
    const q = night.lastQuota;
    if (q) lines.push(`\nCupo: 5 h ${pct(q.five.utilization)} · semanal ${pct(q.seven.utilization)}${q.estimated ? ' (estimado)' : ''}`);
    return lines.join('\n');
  }

  async function updateStatus(night) {
    const text = statusText(night);
    if (!night.statusMsgId) {
      night.statusMsgId = await sendNew(text, log, { silent: true });
      night.lastTelegramText = text;
    } else {
      night.lastTelegramText = await editIfChanged(night.statusMsgId, text, night.lastTelegramText, log);
    }
    save(night);
  }

  // ─── Un intento de un trabajo ──────────────────────────────────────────────

  function buildPrompt(job, wt, night, budgetUsd, horaLimite) {
    let prompt = readFileSync(resolve(promptsDir, `${job.agent}.md`), 'utf8');
    // Foco temporal (config/foco-nocturno.json): solo rige entre sus fechas; el resumen no lo lleva.
    if (job.agent !== 'resumen-ceo') {
      prompt = bloqueFoco(leerFoco(rutaFoco, log), night.nightId) + prompt;
    }
    const dow = new Date(now()).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
    prompt = prompt
      .replace(/\{\{DATE\}\}/g, night.nightId)
      .replace(/\{\{DAY_OF_WEEK\}\}/g, dow)
      .replace(/\{\{REPO_ROOT\}\}/g, wt.wtPath)
      .replace(/\{\{WORKTREE_PATH\}\}/g, wt.wtPath)
      .replace(/\{\{BRANCH\}\}/g, wt.branch)
      .replace(/\{\{LOGS_DIR\}\}/g, logsDir)
      .replace(/\{\{HORA_LIMITE\}\}/g, horaLimite);
    const cov = coverage.promptBlock({ agent: job.agent, round: job.round, nightId: night.nightId });
    prompt = prompt.includes('{{COVERAGE_BLOCK}}') ? prompt.replace(/\{\{COVERAGE_BLOCK\}\}/g, cov) : `${prompt}\n${cov}`;
    prompt += `\n${readFileSync(resolve(promptsDir, 'merge-rule.md'), 'utf8')}`;
    prompt += `\n${readFileSync(resolve(promptsDir, 'night-rules.md'), 'utf8')}`;
    if (budgetUsd) prompt += `\n${budgetPromptBlock({ budgetUsd, usdPerPct: night.budget.usdPerPct })}`;
    if (job.attempts.length > 0 || job.carriedFrom) {
      prompt += [
        '',
        '## RETOMA — este trabajo quedó en pausa por límite de cupo y lo estás continuando',
        `Intento ${job.attempts.length + 1}${job.carriedFrom ? ` (empezó la noche ${job.carriedFrom})` : ''}. Tu worktree y tu rama ya tienen lo avanzado:`,
        '```bash',
        'git log --oneline origin/main..HEAD',
        'git status --short',
        `gh pr list --head ${wt.branch} --state all --json number,title,state,url`,
        'ls -t "$CEO_LOGS"/*-pendientes-*.md 2>/dev/null | head -5',
        '```',
        'No repitas lo que ya está hecho. Primero termina lo que quedó a medio camino (PR abierto, checks pendientes),',
        'después sigue con lo nuevo. Si ya no queda nada útil, documenta y termina.',
      ].join('\n');
    }
    return prompt;
  }

  function childEnv() {
    // Sin ANTHROPIC_API_KEY (plan Max, no API) ni tokens de Supabase/Vercel: ver envParaClaude.
    const env = envParaClaude();
    env.CEO_LOGS = logsDir;
    env.CEO_NIGHT = '1';
    // Que ningún agente reemplace claude.exe a mitad de la noche mientras otros lo usan
    // (la versión cambió dos noches seguidas). Se actualiza con las sesiones de día.
    env.DISABLE_AUTOUPDATER = '1';
    return env;
  }

  /** Lee el cupo; si el CLI no responde, reintenta con espera creciente. */
  async function probeWithRetry() {
    let probe;
    for (let i = 0; ; i++) {
      probe = probeQuota({ bin: claudeBin(), env: childEnv(), cwd: repoRoot });
      if (probe.seen || probe.exitCode === 0) return probe;
      if (i >= cliRetryDelays.length) return probe;
      log(`El CLI no respondió al leer el cupo (exit ${probe.exitCode}, intento ${i + 1}). Reintento en ${Math.round(cliRetryDelays[i] / 1000)} s.`);
      await sleep(cliRetryDelays[i]);
    }
  }

  async function runJob(night, job) {
    const cfg = cfgDe(night, job.agent);
    if (!cfg || !existsSync(resolve(promptsDir, `${job.agent}.md`))) {
      job.status = 'failed_real';
      notify(night, `Trabajo ${job.key}: no hay configuración o prompt para ${job.agent}.`, { now: now() });
      return {};
    }
    if (job.attempts.length >= MAX_ATTEMPTS_PER_JOB) {
      job.status = 'stuck';
      notify(night, `${job.agent} (r${job.round}) llegó a ${MAX_ATTEMPTS_PER_JOB} intentos; se deja.`, { now: now() });
      return {};
    }

    const budgetUsd = night.budget ? agentBudget({
      poolUsd: night.budget.poolUsd, spentUsd: night.budget.spentUsd,
      agentsLeft: night.jobs.filter(j => RUNNABLE.has(j.status)).length,
    }) : null;
    if (night.budget && budgetUsd == null) return { poolEmpty: true };

    try { await safetyCheck(night); } catch (e) { log(`⚠ Safety check: ${e.message}`); }

    let wt;
    try {
      wt = ensureWorktree({ repoRoot, nightId: job.carriedFrom || night.nightId, agent: job.agent, round: job.round, prefix: cfg.prefix, existing: job });
    } catch (e) {
      job.status = 'failed_real';
      job.attempts.push({ n: job.attempts.length + 1, kind: 'real', error: `worktree: ${e.message.slice(0, 200)}`, at: new Date(now()).toISOString() });
      log(`✘ Worktree de ${job.agent}: ${e.message}`);
      return {};
    }
    job.wtPath = wt.wtPath;
    job.branch = wt.branch;
    job.status = 'running';
    save(night);
    await updateStatus(night);

    const n = job.attempts.length + 1;
    const logFile = resolve(logsDir, `${night.nightId}-r${job.round}-${job.agent}-a${n}.log`);
    const before = headFingerprint(wt.wtPath);
    const startedAt = now();
    log(`═══ ${job.agent} (r${job.round}) intento ${n}${wt.reused ? ' — retomando' : ''} ═══`);

    const budget = budgetUsd ? {
      budgetUsd, correction: night.budget.correction,
      statusFile: logFile.replace(/\.log$/, '.budget.json'), settingsFile: logFile.replace(/\.log$/, '.settings.json'),
    } : null;
    const env = childEnv();
    if (budget) {
      const hook = `node "${BUDGET_HOOK.replace(/\\/g, '/')}"`;
      writeFileSync(budget.settingsFile, JSON.stringify({ hooks: { PostToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: hook }] }] } }));
      env.CEO_BUDGET_FILE = budget.statusFile;
      log(`${job.agent}: presupuesto US$${budgetUsd.toFixed(1)} (pozo US$${(night.budget.poolUsd - night.budget.spentUsd).toFixed(1)}).`);
    }
    const timeoutMs = plazoDelIntento(night, cfg, now());
    const horaLimite = new Date(now() + timeoutMs).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
    const res = await runClaude({
      prompt: buildPrompt(job, wt, night, budgetUsd, horaLimite), cwd: wt.wtPath, env,
      maxTurns: cfg.maxTurns, timeoutMs, logFile, repoRoot, log, budget,
    });
    if (res.meter) {
      night.budget.spentUsd += res.meter.usd;
      if (res.meter.finalUsd != null) appendCalibration(calibrationFile, { kind: 'attempt', at: new Date(now()).toISOString(), agent: job.agent, rawUsd: res.meter.rawUsd, realUsd: res.meter.finalUsd });
    }

    const cls = classifyAttempt(res);
    night.lastQuota = mergeQuota(night.lastQuota, cls.quota);
    recordQuota(cls.quota, `${job.agent}-a${n}`);
    const progress = before !== headFingerprint(wt.wtPath);
    const kind = res.violation ? 'real' : cls.kind;

    for (const v of scanViolations(res.output, { repoRoot })) {
      notify(night, `${v.severity === 'p0' ? '🚨' : '⚠️'} ${job.agent}: regla "${v.rule}" — ${v.detail}`, { now: now(), kind: v.severity === 'p0' ? 'p0' : 'info' });
    }

    job.attempts.push({
      n, kind, logFile, numTurns: cls.numTurns, progress, usd: res.meter ? Math.round(res.meter.usd * 100) / 100 : null,
      minutes: Math.round((now() - startedAt) / 60000),
      resultText: cls.resultText, violation: res.violation?.rule || null,
      at: new Date(startedAt).toISOString(),
    });
    const status = applyAttempt(job, { kind, progress, numTurns: cls.numTurns });
    coverage.updateAfterRun({ agent: job.agent, nightId: night.nightId });
    log(`═══ ${job.agent}: ${kind} → ${status} (${job.attempts.at(-1).minutes} min, ${cls.numTurns} turnos, avance: ${progress ? 'sí' : 'no'}) ═══`);

    if (status === 'cut') notify(night, `✂️ ${job.agent} (r${job.round}) cortado por ${res.cut === 'bucle' ? 'vueltas en círculo' : 'tope de presupuesto'} (US$${res.meter?.usd.toFixed(1)}). Log: ${logFile}`, { now: now() });
    if (status === 'stuck') notify(night, `🪨 ${job.agent} (r${job.round}) se pausó 2 veces sin avanzar; se deja. Log: ${logFile}`, { now: now() });
    if (TERMINAL.has(status)) {
      // También con "ok": un agente que decidió no abrir PR puede dejar commits valiosos.
      soltarTrabajo(night, job);
    }
    save(night);

    if (status === 'paused_limit') return { pauseUntil: resumeTimeFor(cls.resetsAt, now()) };
    if (status === 'paused_weekly') {
      const retoma = retomaSemanalDeMision(night, cls.resetsAt);
      if (!retoma) return { frozen: true };
      job.status = 'paused_limit'; // la misión sigue el mismo día: el trabajo queda listo para retomarse
      save(night);
      return { pauseUntil: retoma, reason: `cupo semanal agotado durante ${job.agent}` };
    }
    return {};
  }

  // ─── Pausa, cierre y briefing ──────────────────────────────────────────────

  /**
   * Una misión no se congela por el semanal si este se renueva antes de su hora tope: espera la renovación y sigue
   * (16-dic-2026: la misión de diseño parte de madrugada y el semanal se renueva a las 11:00). null = congelar.
   */
  function retomaSemanalDeMision(night, resetsAt) {
    if (!night.mision || !resetsAt) return null;
    const retoma = resumeTimeFor(resetsAt, now());
    return enHorario(night, retoma) ? retoma : null;
  }

  async function pause(night, until, reason) {
    night.waits = (night.waits || 0) + 1;
    if (night.waits > MAX_WAITS_PER_NIGHT) {
      notify(night, `La noche ${night.nightId} ya esperó ${MAX_WAITS_PER_NIGHT} renovaciones de cupo; se cierra para no quedar en bucle.`, { now: now() });
      return finish(night);
    }
    if (!enHorario(night, until)) {
      log(`El cupo se renueva ${new Date(until).toLocaleString('es-CL')}, fuera de la noche: cierro y lo pausado sigue la próxima.`);
      return finish(night);
    }
    night.status = 'waiting';
    night.resumeAt = new Date(until).toISOString();
    scheduleResume({ at: until, scriptPath, repoRoot });
    log(`⏸️ Pausa: ${reason}. Retoma ${new Date(until).toLocaleString('es-CL')} (tarea de Windows con WakeToRun).`);
    save(night);
    await updateStatus(night);
  }

  function fallbackSummary(night) {
    const s = summarizeJobs(night);
    let prs = '';
    try {
      const raw = execFileSync('gh', ['pr', 'list', '--state', 'all', '--search', `created:>=${night.nightId.slice(0, 10)}`, '--json', 'number,title,state', '--limit', '20'], { cwd: repoRoot, encoding: 'utf8', timeout: 60000, windowsHide: true });
      prs = JSON.parse(raw || '[]').map(p => `• #${p.number} [${p.state}] ${p.title}`).join('\n');
    } catch { prs = '(no pude listar PRs)'; }
    return [
      `📋 Resumen CEO — noche ${night.nightId} (sin IA: no quedaba cupo)`,
      `OK ${s.ok} · fallidos ${s.failed} · timeout ${s.timeout} · atascados ${s.stuck} · cortados ${s.cut} · en pausa ${s.pausedWeekly + s.pausedLimit} · sin empezar ${s.pending}`,
      night.status === 'frozen_weekly' || night.frozen ? 'La cola se congeló por el límite semanal; lo pausado se retoma la próxima noche.' : '',
      prs ? `\nPRs:\n${prs}` : '\nSin PRs.',
    ].filter(Boolean).join('\n');
  }

  async function runSummary(night) {
    const resumen = agents.find(a => a.name === 'resumen-ceo');
    const q = night.lastQuota;
    const blocked = !q || weeklyBlock(q, { now: now(), dailyUse: dailyUse() }) || windowExhausted(freshQuota(q, now()).five);
    if (resumen && !blocked && existsSync(resolve(promptsDir, 'resumen-ceo.md'))) {
      const jobsJson = JSON.stringify(night.jobs.map(j => ({ agent: j.agent, round: j.round, status: j.status, carriedFrom: j.carriedFrom || null, attempts: j.attempts })), null, 2);
      const prompt = readFileSync(resolve(promptsDir, 'resumen-ceo.md'), 'utf8')
        .replace(/\{\{DATE\}\}/g, night.nightId.slice(0, 10))
        .replace(/\{\{NIGHT_ID\}\}/g, night.nightId)
        .replace(/\{\{DAY_OF_WEEK\}\}/g, new Date(now()).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase())
        .replace(/\{\{REPO_ROOT\}\}/g, repoRoot)
        .replace(/\{\{LOGS_DIR\}\}/g, logsDir)
        .replace('{{PARTIALS_JSON}}', jobsJson)
        + `\n\nAvisos de la noche (inclúyelos en el briefing):\n${night.notifications.filter(x => !x.sent).map(x => `- ${x.text}`).join('\n') || '- (ninguno)'}\n`;
      const logFile = resolve(logsDir, `${night.nightId}-resumen-ceo-a1.log`);
      const res = await runClaude({ prompt, cwd: repoRoot, env: childEnv(), maxTurns: resumen.maxTurns, timeoutMs: resumen.timeout * 60 * 1000, logFile, repoRoot, log });
      const cls = classifyAttempt(res);
      log(`resumen-ceo: ${cls.kind}`);
      if (cls.kind === 'ok') {
        for (const x of night.notifications) if (x.kind !== 'p0') x.sent = true; // ya van dentro del briefing
        return true;
      }
    }
    const id = await sendNew(fallbackSummary(night), log);
    return Boolean(id);
  }

  async function finish(night) {
    if (night.status === 'frozen_weekly') night.frozen = true;
    const b = night.budget;
    const sevenEnd = night.lastQuota?.seven?.utilization;
    if (b && !b.calibrated && b.sevenStart != null && sevenEnd != null && b.spentUsd > 0) {
      b.calibrated = true;
      appendCalibration(calibrationFile, { kind: 'night', nightId: night.nightId, usd: b.spentUsd, sevenStart: b.sevenStart, sevenEnd });
    }
    if (!night.summarySent) {
      const at = nextQuietEnd(now());
      if (at > now()) {
        // Cola terminada de madrugada: el briefing sale a las 07:30, no a las 3 am.
        night.status = 'waiting';
        night.resumeAt = new Date(at).toISOString();
        night.summaryOnly = true;
        scheduleResume({ at, scriptPath, repoRoot });
        log(`Cola terminada. Briefing programado para ${new Date(at).toLocaleTimeString('es-CL')}.`);
        save(night);
        await updateStatus(night);
        return;
      }
      night.summarySent = await runSummary(night);
    }
    await flushNotifications(night, log, { quietUntilPassed: true });
    night.status = 'done';
    night.resumeAt = null;
    save(night);
    await updateStatus(night);
    log(`Noche ${night.nightId} cerrada.`);
  }

  // ─── Entrada: --night ──────────────────────────────────────────────────────

  async function runNight() {
    if (existsSync(pauseFile)) {
      log('PAUSE presente: la noche no corre.');
      return;
    }
    const lock = acquirePidLock(nightLock, { cmdContains: OWNER_CMD });
    if (!lock.ok) {
      log(`Otra noche ya está corriendo (PID ${lock.holder ?? '?'}). Salgo.`);
      return;
    }
    let night = null;
    try {
      clearResume();
      night = openNight();

      const authOk = refreshAuth ? await refreshAuth() : true;
      if (!authOk) {
        notify(night, '🚨 CEO Autónomo: la sesión de Claude Code no está autenticada. Abre Claude Code y corre /login.', { now: now(), kind: 'p0' });
        await flushNotifications(night, log, { quietUntilPassed: false });
        save(night);
        return;
      }

      const version = claudeVersion();
      log(`CLI de los agentes: ${claudeBin()} (versión ${version ?? '?'}).`);
      if (version && version !== 'fake' && versionLt(version, MIN_CLI)) {
        notify(night, `⚠️ Los agentes usan Claude Code ${version}, más viejo que ${MIN_CLI}: el cupo se estima en vez de medirse. Actualiza con: npm i -g @anthropic-ai/claude-code`, { now: now() });
      }

      const interactive = listClaudeCli().filter(p => p.kind === 'interactive');
      if (interactive.length) {
        notify(night, `Había ${interactive.length} sesión(es) interactiva(s) de Claude Code abiertas al partir la noche (consumen el mismo cupo). No las toqué.`, { now: now() });
      }

      const probe = await probeWithRetry();
      recordQuota(probe, 'probe');
      if (!probe.seen && probe.exitCode !== 0) {
        // El CLI no responde (recién salido de la suspensión, sin red, instalación rota):
        // no se lanza nada a ciegas, pero tampoco se pierde la noche: se reprograma.
        night.cliReschedules = (night.cliReschedules || 0) + 1;
        const retryAt = now() + CLI_RESCHEDULE_MS;
        if (night.cliReschedules <= MAX_CLI_RESCHEDULES && enHorario(night, retryAt)) {
          night.status = 'waiting';
          night.resumeAt = new Date(retryAt).toISOString();
          scheduleResume({ at: retryAt, scriptPath, repoRoot });
          log(`El CLI sigue sin responder (exit ${probe.exitCode}). Reintento la noche ${new Date(retryAt).toLocaleTimeString('es-CL')} (${night.cliReschedules}/${MAX_CLI_RESCHEDULES}).`);
          save(night);
          await updateStatus(night);
          return;
        }
        log(`El CLI no respondió en toda la noche (exit ${probe.exitCode}): la noche no corre; lo pendiente sigue la próxima.`);
        notify(night, `🚨 CEO Autónomo: el CLI de Claude no respondió al leer el cupo (exit ${probe.exitCode}) en ${night.cliReschedules} intentos a lo largo de la noche. La noche no corre; lo pendiente sigue la próxima. ${probe.raw.slice(-200)}`, { now: now(), kind: 'p0' });
        save(night);
        return;
      }
      night.cliReschedules = 0;
      night.lastQuota = mergeQuota(night.lastQuota, probe);
      if (night.budget && night.budget.sevenStart == null) night.budget.sevenStart = probe.seven.utilization ?? null;
      log(`Cupo: 5 h ${pct(probe.five.utilization)} (${probe.five.status ?? '?'}), semanal ${pct(probe.seven.utilization)}${probe.estimated ? ' (estimado)' : ''}.`);

      // Retoma solo para el briefing de las 07:30 (la cola ya había terminado):
      // pasa por auth y probe para no decidir con un cupo viejo (hallazgo Fable).
      if (night.summaryOnly) {
        night.summaryOnly = false;
        await finish(night);
        return;
      }

      for (;;) {
        if (existsSync(pauseFile)) { log('PAUSE apareció: detengo la cola.'); break; }
        const d = decideStart(night.lastQuota, { now: now(), dailyUse: dailyUse(), esperarReset: !night.mision });
        if (d.action === 'skip_weekly') {
          const retoma = retomaSemanalDeMision(night, d.resetsAt);
          if (retoma) { await pause(night, retoma, `${d.reason}; la misión espera la renovación`); return; }
          freezeWeekly(night);
          const when = d.resetsAt ? new Date(d.resetsAt).toLocaleString('es-CL') : '?';
          notify(night, `🧊 Esta noche los agentes se detienen: ${d.reason}. El semanal se renueva ${when}. Lo pausado se retoma la próxima noche.`, { now: now() });
          break;
        }
        if (d.action === 'wait') { await pause(night, d.until, d.reason); return; }

        const job = nextJob(night);
        if (!job) break;
        if (!enHorario(night, now())) { log(`Pasó la hora tope (${night.mision?.finHora ?? '07:30'}): no empiezo trabajo nuevo; lo pendiente sigue la próxima noche.`); break; }

        const cfg = cfgDe(night, job.agent);
        if (cfg && restanteDeMision(night, cfg, now()) < MISION_MINIMO_MS && night.mision.agentes.at(-1).name !== cfg.name) {
          log(`${job.agent}: no alcanza el tiempo; se lo dejo a la última etapa.`);
          job.status = 'expired';
          soltarTrabajo(night, job);
          save(night);
          continue;
        }

        const r = await runJob(night, job);
        if (r.poolEmpty) { log(`Pozo de la noche agotado (US$${night.budget.spentUsd.toFixed(1)} de US$${night.budget.poolUsd.toFixed(1)}).`); break; }
        if (r.pauseUntil) { await pause(night, r.pauseUntil, r.reason ?? `cupo de 5 h agotado durante ${job.agent}`); return; }
        if (r.frozen) {
          freezeWeekly(night);
          notify(night, `🧊 Se acabó el cupo semanal durante ${job.agent}. Lo pausado se retoma la próxima noche.`, { now: now() });
          break;
        }
        await updateStatus(night);
      }
      await finish(night);
    } catch (e) {
      log(`🔴 Error del scheduler: ${e.message}\n${e.stack}`);
      if (night) {
        notify(night, `🔴 CEO Autónomo: error del scheduler — ${e.message.slice(0, 300)}`, { now: now(), kind: 'p0' });
        try { await flushNotifications(night, log, { quietUntilPassed: false }); } catch { /* el watchdog reintenta */ }
        save(night);
      }
    } finally {
      if (night) {
        try { await flushNotifications(night, log, { quietUntilPassed: quietPassed(now()) }); save(night); } catch { /* idem */ }
      }
      releasePidLock(nightLock);
    }
  }

  // ─── Entrada: --watchdog (08:00 y 12:00) ───────────────────────────────────

  /** Aviso diurno: el semanal se gasta más rápido que la semana. Nunca rompe el watchdog. */
  async function checkWeeklyPace() {
    try {
      const probe = probeQuota({ bin: claudeBin(), env: childEnv(), cwd: repoRoot });
      recordQuota(probe, 'watchdog');
      if (!probe.seen) { log('Ritmo semanal: no pude leer el cupo.'); return; }
      const a = weeklyPaceAlert(probe, { now: now() });
      if (!a) { log(`Ritmo semanal OK: ${pct(probe.seven.utilization)}.`); return; }
      const agota = a.agotaEn ? ` A este ritmo se agota el ${new Date(a.agotaEn).toLocaleString('es-CL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.` : '';
      await sendNew(`⛽ Cupo semanal en ${pct(a.utilization)} con ${pct(a.elapsed)} de la semana transcurrida.${agota} Evitar sesiones o agentes largos; ver docs/claude/modelos.md → Consumo.`, log);
    } catch (e) {
      log(`Ritmo semanal: error ${e.message}`);
    }
  }

  async function runWatchdog() {
    await checkWeeklyPace();
    if (existsSync(pauseFile)) { log('Watchdog: PAUSE presente.'); return; }
    const active = loadJson(activeFile);
    const night = active ? loadJson(nightFile(active.nightId)) : null;
    if (!night) { log('Watchdog: no hay noche activa.'); return; }

    await flushNotifications(night, log, { quietUntilPassed: quietPassed(now()) });
    save(night);

    const holder = lockHolder(nightLock, { cmdContains: OWNER_CMD });
    if (holder) { log(`Watchdog OK: la noche ${night.nightId} sigue corriendo (PID ${holder}).`); return; }

    // Sin scheduler vivo: cualquier `claude -p` del scheduler es huérfano.
    const orphans = listClaudeCli().filter(p => p.kind === 'headless' && /--dangerously-skip-permissions/.test(p.cmd) && /stream-json/.test(p.cmd));
    for (const o of orphans) killTree(o.pid);
    if (orphans.length) notify(night, `Watchdog: maté ${orphans.length} sesión(es) de agente huérfanas (sin scheduler vivo).`, { now: now(), kind: 'p0' });

    if (night.status === 'done') { log(`Watchdog OK: noche ${night.nightId} cerrada.`); save(night); return; }
    const overdue = night.resumeAt && now() - Date.parse(night.resumeAt) > RESUME_OVERDUE_MS;
    if (night.status === 'waiting' && resumeScheduledAt() && !overdue) { log(`Watchdog OK: noche en pausa, retoma ${night.resumeAt}.`); save(night); return; }
    if (overdue) log(`Watchdog: la retoma de las ${night.resumeAt} no ocurrió.`);

    if ((night.watchdogRelaunches || 0) >= 1) {
      notify(night, `🔴 El scheduler de la noche ${night.nightId} murió otra vez y no lo relanzo (ya lo relancé una vez). Revisar ${resolve(logsDir, `${localDate(now())}-scheduler.log`)}.`, { now: now(), kind: 'p0' });
    } else {
      night.watchdogRelaunches = (night.watchdogRelaunches || 0) + 1;
      notify(night, `⚠️ El scheduler de la noche ${night.nightId} estaba detenido (${night.status}) con trabajo pendiente. Lo relancé.`, { now: now(), kind: 'p0' });
      save(night);
      const child = spawn(process.execPath, [scriptPath, '--night'], { cwd: repoRoot, detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    }
    await flushNotifications(night, log, { quietUntilPassed: quietPassed(now()) });
    save(night);
  }

  function status() {
    const active = loadJson(activeFile);
    const night = active ? loadJson(nightFile(active.nightId)) : null;
    if (!night) return 'No hay noche activa.';
    return `${statusText(night)}\n\nEstado: ${night.status}${night.resumeAt ? ` · retoma ${night.resumeAt}` : ''} · scheduler vivo: ${lockHolder(nightLock, { cmdContains: OWNER_CMD }) ? 'sí' : 'no'} · PAUSE: ${existsSync(pauseFile) ? 'sí' : 'no'}`;
  }

  return { runNight, runWatchdog, status, log };
}
