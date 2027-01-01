// Town Hall art is picked by level from public/townhall/th-NN.webp.
// It is Supercell artwork: set VITE_GAME_ART=off to remove it everywhere.
const ON = import.meta.env.VITE_GAME_ART !== 'off';

export const townHallArt = (level: number) =>
  ON && Number.isInteger(level) && level >= 1 && level <= 19 ? `/townhall/th-${String(level).padStart(2, '0')}.webp` : null;

// Card colour by Town Hall tier.
export const tier = (level: number) => (level >= 17 ? 'legend' : level >= 14 ? 'epic' : level >= 10 ? 'rare' : 'common');
