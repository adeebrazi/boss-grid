import { describe, expect, it } from 'vitest';
import { findPrivate } from './redact';

const line = (...texts: string[]) => texts.map((text, i) => ({ text, bbox: { x0: i, y0: 0, x1: i + 1, y1: 1 } }));
const hidden = (texts: string[], names: string[]) => findPrivate([line(...texts)], names).map((b) => texts[b.x0]);

describe('findPrivate', () => {
  it('hides player and clan tags', () => {
    expect(hidden(['#2PYLQGR'], [])).toContain('#2PYLQGR');
    expect(hidden(['2PYLQGRJ'], [])).toContain('2PYLQGRJ');
    expect(hidden(['#', '2PYL'], [])).toEqual(expect.arrayContaining(['#', '2PYL']));
  });

  it('hides account and clan names, including several words and small reading mistakes', () => {
    expect(hidden(['Dragon', 'Slayer', 'XP'], ['Dragon Slayer'])).toEqual(expect.arrayContaining(['Dragon', 'Slayer']));
    expect(hidden(['IronW0lves'], ['Iron Wolves'])).toContain('IronW0lves');
    expect(hidden(['Drag0n'], ['Dragon'])).toContain('Drag0n');
  });

  it('leaves ordinary game text alone', () => {
    expect(hidden(['Town', 'Hall', '16', 'Trophies', '5200', 'LEGEND'], ['Dragon Slayer', 'Iron Wolves'])).toEqual([]);
  });
});
