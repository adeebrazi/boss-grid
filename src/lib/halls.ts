// Words and numbers for each Town Hall's own page (/accounts/th17). The app and the Worker both use them, so they say the same.
import { heroMax, HOME_HEROES, TOP_HALL } from './unlocks';

export const HALLS = Array.from({ length: TOP_HALL - 9 }, (_, i) => TOP_HALL - i); // highest first, down to 10: lower ones are hardly ever listed
export const hallPath = (th: number) => `/accounts/th${th}`;
// 17 for "th17"; null for a listing's token, or a Town Hall the game does not have
export function hallOf(part = ''): number | null {
  const th = Number(/^th(\d{1,2})$/i.exec(part)?.[1]);
  return th >= 1 && th <= TOP_HALL ? th : null;
}
export const heroName = (id: string) => id.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export const hallHeroes = (th: number) => HOME_HEROES.filter((h) => heroMax(h, th) > 0).map((h) => `${heroName(h)} ${heroMax(h, th)}`);
export function hallIntro(th: number, accounts: { xp: number }[]): string {
  if (!accounts.length) return `No Town Hall ${th} account is listed right now. Set an alert and we email you when one is.`;
  const xp = accounts.map((a) => a.xp);
  const [low, high] = [Math.min(...xp), Math.max(...xp)];
  return `${accounts.length} Clash of Clans account${accounts.length === 1 ? '' : 's'} at Town Hall ${th} for sale in India, XP level ${low === high ? low : `${low} to ${high}`}. Each one has real screenshots, and you can chat with the seller before you decide.`;
}
// How many accounts each Town Hall has, highest first.
export const hallCounts = (accounts: { townHall: number }[]) =>
  [...new Set(accounts.map((a) => a.townHall))].sort((a, b) => b - a).map((th) => ({ th, count: accounts.filter((a) => a.townHall === th).length }));
