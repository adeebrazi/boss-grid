/// <reference types="node" />
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import data from './coc.json';
import { ARMY, HEROES, gearFor, prune, unlocked, unlockedOnly } from './coc';
import { isListed, minTownHall } from './unlocks';

describe('picture list', () => {
  const items = Object.entries(data).flatMap(([key, value]) => (key === 'heroes' ? [] : Array.isArray(value) ? value : Object.values(value).flat()));

  it('has an image and a database-safe id for every item', () => {
    for (const { id } of [...items, ...data.heroes]) {
      expect(id).toMatch(/^[a-z][a-z0-9_-]{1,59}$/); // same rule as bg.items_ok
      expect(id.replace(/[_-]/g, '')).not.toMatch(/\d{5}/);
    }
    for (const { id } of items) expect(existsSync(`public/coc/${id}.webp`), id).toBe(true);
  });

  it('drops skins and equipment of heroes that are not picked', () => {
    const picked = ['archer_queen', 'skin-archer_queen-anime', 'gear-aq_giant_arrow', 'skin-barbarian_king-anime', 'gear-bk_rage_vial', 'pet-lassi'];
    expect(prune(picked)).toEqual(['archer_queen', 'skin-archer_queen-anime', 'gear-aq_giant_arrow', 'pet-lassi']);
    expect(gearFor([])).toEqual([]);
  });

  it('knows the Town Hall of every hero, troop, spell, siege machine and pet', () => {
    const limited = [...HEROES.filter((h) => h.village === 'home'), ...ARMY.filter((g) => !g.label.startsWith('Builder')).flatMap((g) => g.items)];
    for (const { id } of limited) expect(isListed(id), id).toBe(true);
    // a typo in unlocks.ts would silently remove a limit
    for (const id of ['gear-aq_giant_arrow', 'gear-mp_power_pump', 'gear-dd_electro_fangs']) expect(items.some((i) => i.id === id), id).toBe(true);
  });

  it('limits picks to what the Town Hall can have', () => {
    expect(unlocked('barbarian_king', 3)).toBe(false);
    expect(unlocked('barbarian_king', 4)).toBe(true);
    expect(gearFor(['barbarian_king'], 7)).toEqual([]); // no Blacksmith yet
    expect(gearFor(['barbarian_king'], 8)[0].items.map((i) => i.id)).not.toContain('gear-bk_vampstache');
    expect(minTownHall('gear-aq_frozen_arrow', 'archer_queen')).toBe(8);
    expect(unlockedOnly(ARMY.slice(0, 1), 1)[0].items.map((i) => i.id)).toEqual(['elixir-archer', 'elixir-barbarian', 'elixir-giant']);
    expect(unlockedOnly(ARMY, 13).map((g) => g.label)).not.toContain('Pets');
    const picked = ['barbarian_king', 'royal_champion', 'skin-royal_champion-anime', 'gear-rc_royal_gem', 'pet-lassi', 'elixir-giant', 'battle_machine', 'scenery-jungle'];
    expect(prune(picked, 12)).toEqual(['barbarian_king', 'elixir-giant', 'battle_machine', 'scenery-jungle']);
  });
});
describe('hero level caps', () => {
  it('follow the Hero Hall each Town Hall allows', async () => {
    const { heroMax } = await import('./unlocks');
    expect(heroMax('barbarian_king', 4)).toBe(10);
    expect(heroMax('archer_queen', 7)).toBe(0); // not unlocked yet
    expect(heroMax('battle_copter', 12)).toBe(35); // Builder Base heroes do not follow the Town Hall
    expect(heroMax('archer_queen', 8)).toBe(10);
    expect(heroMax('minion_prince', 9)).toBe(10);
    expect(heroMax('barbarian_king', 18)).toBe(110);
    expect(heroMax('dragon_duke', 19)).toBe(30);
    expect(heroMax('battle_machine', 19)).toBe(35); // Builder Base: its own cap
  });
});
