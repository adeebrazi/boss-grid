// A half-filled listing, kept on this device. The tag and photos are never saved here.
export const DRAFT_KEY = 'bg-draft';

export type Draft = {
  kind: 'account' | 'clan'; name: string; town_hall: number; xp: string; war_stars: string;
  clan_level: string; clan_league: string; clan_members: string; notes: string; expected_price: string; items: string[];
  private_note: string; // only the seller sees it
  hero_levels: Record<string, number>; gems: string; capital_hall: string; war_wins: string;
};
export const EMPTY_DRAFT: Draft = {
  kind: 'account', name: '', town_hall: 0, xp: '', war_stars: '', clan_level: '', clan_league: 'Unranked', clan_members: '', notes: '', expected_price: '', items: [], private_note: '', hero_levels: {}, gems: '', capital_hall: '', war_wins: '',
};

export function savedDraft(): Draft | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null;
    return saved && Array.isArray(saved.items) ? { ...EMPTY_DRAFT, ...saved } : null;
  } catch {
    return null;
  }
}
