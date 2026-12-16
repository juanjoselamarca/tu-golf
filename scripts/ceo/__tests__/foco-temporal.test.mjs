import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerFoco, focoVigente, bloqueFoco, misionDe } from '../foco-temporal.mjs';

const FOCO = { desde: '2026-11-29', hasta: '2026-12-12', titulo: 'LB Open', instrucciones: ['Solo match play y scramble.'] };

describe('foco temporal de los agentes nocturnos', () => {
  it('rige del primer al último día, inclusive, y se apaga solo el día siguiente', () => {
    expect(focoVigente(FOCO, '2026-11-28')).toBe(false);
    expect(focoVigente(FOCO, '2026-11-29')).toBe(true);
    expect(focoVigente(FOCO, '2026-12-12')).toBe(true);
    expect(focoVigente(FOCO, '2026-12-13')).toBe(false);
  });

  it('el bloque lleva las instrucciones y aclara que night-rules sigue igual; fuera de fecha es vacío', () => {
    const b = bloqueFoco(FOCO, '2026-12-05');
    expect(b).toContain('Solo match play y scramble.');
    expect(b).toContain('night-rules');
    expect(bloqueFoco(FOCO, '2026-12-13')).toBe('');
    expect(bloqueFoco(null, '2026-12-05')).toBe('');
  });

  it('archivo ausente, JSON roto o fechas inválidas → null con aviso, nunca rompe la noche', () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'foco-'));
    const avisos = [];
    expect(leerFoco(resolve(dir, 'no-existe.json'))).toBeNull();
    writeFileSync(resolve(dir, 'roto.json'), '{ no es json');
    expect(leerFoco(resolve(dir, 'roto.json'), m => avisos.push(m))).toBeNull();
    writeFileSync(resolve(dir, 'al-reves.json'), JSON.stringify({ ...FOCO, desde: '2026-12-20' }));
    expect(leerFoco(resolve(dir, 'al-reves.json'), m => avisos.push(m))).toBeNull();
    expect(avisos).toHaveLength(2);
  });

  it('el config real del repo es válido y cada agente de misión tiene su prompt', () => {
    const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    const f = leerFoco(resolve(repo, 'config/foco-nocturno.json'));
    expect(f).not.toBeNull();
    for (const noche of Object.keys(f.noches ?? {})) {
      const m = misionDe(f, noche);
      expect(m, noche).not.toBeNull();
      for (const a of m.agentes) expect(existsSync(resolve(repo, `scripts/ceo-prompts/${a.name}.md`)), a.name).toBe(true);
    }
  });
});

describe('noche de misión', () => {
  const agente = { name: 'mision-x', prefix: 'feat', timeout: 100, maxTurns: 500 };
  const mision = { pozoSemanal: 0.3, finHora: '10:30', agentes: [agente] };
  const foco = (m = mision) => ({ ...FOCO, noches: { '2026-12-05': m } });

  it('rige solo su noche: ni la anterior, ni la siguiente, ni una segunda noche del mismo día', () => {
    expect(misionDe(foco(), '2026-12-05')).toEqual(mision);
    for (const otra of ['2026-12-04', '2026-12-06', '2026-12-05-2']) expect(misionDe(foco(), otra), otra).toBeNull();
    expect(bloqueFoco(foco(), '2026-12-05')).toContain('LB Open');
    expect(bloqueFoco(foco(), '2026-12-05-2')).toBe('');
    expect(misionDe(FOCO, '2026-12-05')).toBeNull();
    expect(misionDe(null, '2026-12-05')).toBeNull();
  });

  it('mal escrita → se ignora entera y avisa', () => {
    const malas = [
      { ...mision, pozoSemanal: 0.9 }, { ...mision, pozoSemanal: undefined }, { ...mision, finHora: '25:00' },
      { ...mision, finHora: '13:00' }, { ...mision, agentes: [] }, { ...mision, agentes: [agente, agente] },
      { ...mision, agentes: [{ ...agente, name: '../x' }] }, { ...mision, agentes: [{ ...agente, prefix: null }] },
    ];
    const avisos = [];
    for (const m of malas) expect(misionDe(foco(m), '2026-12-05', t => avisos.push(t))).toBeNull();
    expect(avisos).toHaveLength(malas.length);
  });
});
