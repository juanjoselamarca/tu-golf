import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerFoco, focoVigente, bloqueFoco } from '../foco-temporal.mjs';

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

  it('el config real del repo es válido y termina el 12-dic-2026', () => {
    const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    const f = leerFoco(resolve(repo, 'config/foco-nocturno.json'));
    expect(f).not.toBeNull();
    expect(f.hasta).toBe('2026-12-12');
    expect(JSON.parse(readFileSync(resolve(repo, 'config/foco-nocturno.json'), 'utf8')).desde).toBe('2026-11-29');
  });
});
