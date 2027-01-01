import { describe, expect, it } from 'vitest';
import { canWrite } from './chatRules';

const chat = (o: object) => ({ status: 'open', listing_id: 5, team_invited: false, ...o });

describe('who may write in a chat', () => {
  it('keeps staff out of a buyer–seller chat until the team is invited', () => {
    expect(canWrite(chat({}), true)).toBe(false);
    expect(canWrite(chat({ team_invited: true }), true)).toBe(true);
    expect(canWrite(chat({}), false)).toBe(true);
    expect(canWrite(chat({ listing_id: null }), true)).toBe(true); // a chat with the team
    expect(canWrite(chat({ status: 'closed', team_invited: true }), true)).toBe(false);
  });

  it('lets a super admin write in every chat, invited or not, open or closed', () => {
    expect(canWrite(chat({}), true, true)).toBe(true);
    expect(canWrite(chat({ status: 'closed' }), true, true)).toBe(true);
    expect(canWrite(chat({ status: 'closed', listing_id: null }), true, true)).toBe(true);
    expect(canWrite(chat({ status: 'closed', listing_id: null }), true)).toBe(false); // other admins
    expect(canWrite(chat({ status: 'closed' }), false)).toBe(false); // the buyer and the seller
  });
});
