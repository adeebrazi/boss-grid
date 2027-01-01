// The lowest Town Hall at which each item can be owned.
// Source: clash-of-clans.1337wiki.com (town-hall, spells, pets, siege-machines, super-troops, hero-equipment),
// read December 2026 when Town Hall 19 was the highest. A fan site, so recheck after game updates.
// Not limited by Town Hall here: Builder Base (not stated there), Clan Capital, sceneries.
const by = (prefix: string, levels: Record<number, string>) =>
  Object.entries(levels).flatMap(([th, names]) => names.split(' ').map((name) => [prefix + name, Number(th)] as const));

const AT: Record<string, number> = Object.fromEntries([
  ...by('', { 4: 'barbarian_king', 8: 'archer_queen', 9: 'minion_prince', 11: 'grand_warden', 13: 'royal_champion', 15: 'dragon_duke' }),
  ...by('elixir-', {
    1: 'archer barbarian giant', 2: 'goblin', 3: 'wall_breaker', 4: 'balloon', 5: 'wizard', 6: 'healer', 7: 'dragon', 8: 'pekka', 9: 'baby_dragon',
    10: 'miner', 11: 'electro_dragon', 12: 'yeti', 13: 'dragon_rider', 14: 'electro_titan', 15: 'root_rider', 16: 'thrower', 17: 'meteor_golem',
  }),
  ...by('dark-', {
    7: 'minion hog_rider', 8: 'valkyrie golem', 9: 'witch lava_hound', 10: 'bowler', 11: 'ice_golem', 12: 'headhunter', 13: 'apprentice_warden',
    14: 'druid', 15: 'furnace', 16: 'ruin_witch',
  }),
  // boosting your own troop, not receiving one as a donation
  ...by('super-', {
    11: 'super_barbarian super_archer sneaky_goblin super_wall_breaker',
    12: 'super_giant rocket_balloon super_wizard super_dragon inferno_dragon super_minion super_valkyrie super_witch ice_hound super_bowler',
    13: 'super_miner super_hog_rider',
  }),
  ...by('spell-', { 5: 'lightning', 6: 'heal', 7: 'rage', 9: 'freeze jump', 10: 'clone', 11: 'invisibility', 13: 'recall', 15: 'revive', 16: 'totem', 17: 'heroic_spell' }),
  ...by('darkspell-', { 8: 'poison earthquake', 9: 'haste skeleton', 10: 'bat', 12: 'overgrowth', 14: 'ice_block' }),
  ...by('siege-', { 12: 'wall_wrecker battle_blimp stone_slammer', 13: 'siege_barracks log_launcher', 14: 'flame_flinger', 15: 'battle_drill', 16: 'troop_launcher', 17: 'sky_wagon' }),
  ...by('pet-', { 14: 'lassi electro_owl mighty_yak unicorn', 15: 'frosty diggy poison_lizard phoenix', 16: 'spirit_fox angry_jelly', 17: 'sneezy', 18: 'greedy_raven' }),
  // Equipment that needs a particular Blacksmith level. All other equipment needs its hero and a Blacksmith (Town Hall 8).
  // mp_power_pump is assumed to be the source's "Noble Iron".
  ...by('gear-', {
    9: 'aq_giant_arrow', 10: 'bk_vampstache mp_iron_pants', 11: 'gw_rage_gem', 12: 'aq_healer_puppet mp_power_pump', 13: 'gw_healing_tome',
    14: 'rc_hog_rider_puppet', 15: 'rc_haste_vial', 16: 'dd_stun_blast', 17: 'dd_electro_fangs',
  }),
]);
const BLACKSMITH = 8;

export function minTownHall(id: string, hero?: string | null): number {
  if (id.startsWith('gear-')) return Math.max(BLACKSMITH, AT[id] ?? 1, hero ? (AT[hero] ?? 1) : 1);
  return AT[id] ?? 1;
}
export const isListed = (id: string) => id in AT;
// Highest level of each Home Village hero by Hero Hall level (first number = Hero Hall 1). Hero Hall level n needs Town Hall HALL_TH[n - 1].
// Source: clashofclans.fandom.com/wiki/Hero_Hall, read December 2026 (Hero Hall 13 at Town Hall 19). Recheck after game updates.
const HALL_TH = [4, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
export const TOP_HALL = HALL_TH[HALL_TH.length - 1]; // the highest Town Hall in the game
const HERO_CAP: Record<string, number[]> = {
  barbarian_king: [10, 20, 30, 40, 50, 65, 75, 85, 90, 95, 100, 110, 115],
  archer_queen: [0, 10, 30, 40, 50, 65, 75, 85, 90, 95, 100, 110, 115],
  minion_prince: [0, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100],
  grand_warden: [0, 0, 0, 0, 20, 40, 50, 60, 65, 70, 75, 85, 90],
  royal_champion: [0, 0, 0, 0, 0, 0, 25, 30, 40, 45, 50, 55, 60],
  dragon_duke: [0, 0, 0, 0, 0, 0, 0, 0, 10, 15, 20, 25, 30],
};
export const HOME_HEROES = Object.keys(HERO_CAP);
// Builder Base heroes do not depend on the Town Hall. Highest level 35 for both (Builder Hall 10), same source as above.
const BUILDER_CAP: Record<string, number> = { battle_machine: 35, battle_copter: 35 };
// 0 when the hero has no level cap here (not unlocked yet).
export function heroMax(hero: string, th: number): number {
  if (hero in BUILDER_CAP) return th > 0 ? BUILDER_CAP[hero] : 0;
  const hall = HALL_TH.filter((t) => t <= th).length;
  return hall ? (HERO_CAP[hero]?.[hall - 1] ?? 0) : 0;
}
