// The picture list behind listings. coc.json and public/coc are made by scripts/build-assets.py.
// A listing stores only item ids. VITE_GAME_ART=off shows names without any Supercell artwork.
import data from './coc.json';
import { minTownHall } from './unlocks';

export type Item = { id: string; name: string };
export type Group = { label: string; items: Item[] };

const ON = import.meta.env.VITE_GAME_ART !== 'off';
export const itemImage = (id: string) => (ON ? `/coc/${id}.webp` : null);

const skins: Record<string, Item[]> = data.skins;
// A hero is shown with its classic look, which everyone has, so "classic" is not offered as a skin.
export const HEROES = data.heroes.map((h) => ({ ...h, art: h.image }));
export const heroArt = (id: string) => itemImage(HEROES.find((h) => h.id === id)?.art ?? id);
export const skinsOf = (hero: string) => skins[hero].filter((s) => !s.id.endsWith('-classic'));
export const SCENERIES: Item[] = data.sceneries;
export const BUILDER_HALLS: Item[] = data.builderHalls;

export const ARMY: Group[] = [
  { label: 'Elixir troops', items: data.troops },
  { label: 'Dark elixir troops', items: data.darkTroops },
  { label: 'Super troops', items: data.superTroops },
  { label: 'Spells', items: data.spells },
  { label: 'Siege machines', items: data.sieges },
  { label: 'Pets', items: data.pets },
  { label: 'Builder Base troops', items: data.builderTroops },
];
export const CAPITAL: Group[] = [
  { label: 'Capital troops', items: data.capitalTroops },
  { label: 'Capital spells', items: data.capitalSpells },
];

// Can this item be owned at this Town Hall? No Town Hall (a clan, or not chosen yet) means no limit.
const OWNER = new Map(data.equipment.map((e) => [e.id, e.hero]));
export const unlocked = (id: string, th = 0) => th === 0 || minTownHall(id.startsWith('skin-') ? id.split('-')[1] : id, OWNER.get(id)) <= th;
export const unlockedOnly = (groups: Group[], th = 0): Group[] =>
  groups.map((g) => ({ label: g.label, items: g.items.filter((i) => unlocked(i.id, th)) })).filter((g) => g.items.length > 0);

// Equipment of the heroes picked so far, as far as the Town Hall allows.
export function gearFor(picked: string[], th = 0): Group[] {
  const heroes = HEROES.filter((h) => picked.includes(h.id) && h.village === 'home');
  return unlockedOnly(heroes.map((h) => ({ label: h.name, items: data.equipment.filter((e) => e.hero === h.id) as Item[] })), th);
}

// Drops anything the Town Hall cannot have, and skins and equipment whose hero is no longer picked.
export function prune(picked: string[], th = 0): string[] {
  const kept = picked.filter((id) => unlocked(id, th));
  const gear = new Set(gearFor(kept, th).flatMap((g) => g.items.map((i) => i.id)));
  return kept.filter((id) => {
    if (id.startsWith('gear-')) return gear.has(id);
    if (id.startsWith('skin-')) return kept.includes(id.split('-')[1]);
    return true;
  });
}

// The picked items under headings, for showing a listing. Unknown ids are left out.
export function grouped(ids: string[]): Group[] {
  const all: Group[] = [
    { label: 'Heroes', items: HEROES },
    ...HEROES.map((h) => ({ label: `${h.name} skins`, items: skins[h.id] })),
    { label: 'Equipment', items: data.equipment },
    { label: 'Builder Hall', items: BUILDER_HALLS },
    ...ARMY,
    ...CAPITAL,
    { label: 'Sceneries', items: SCENERIES },
  ];
  const has = new Set(ids);
  return all.map((g) => ({ label: g.label, items: g.items.filter((i) => has.has(i.id)) })).filter((g) => g.items.length > 0);
}
