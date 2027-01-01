// Mirrors bg.writer (supabase/050-super-admins-closed-chats.sql): a super admin writes in every chat, and a reply opens a closed one again;
// other staff write in a buyer–seller chat only once the team is invited.
export const canWrite = (c: { status: string; listing_id: number | null; team_invited?: boolean }, staff: boolean, superAdmin = false) =>
  superAdmin || (c.status === 'open' && !(staff && c.listing_id && !c.team_invited));

// What the pay page writes to the team for a buyer. "and", not commas: the chat filter takes a row of numbers for a phone number.
export const askToPay = (orders: number[]) => `I want to pay for order ${orders.join(' and ')}. Please send me the payment details.`;

// Seconds between two messages from one person, the same as in send_message (supabase/052-no-contacts-in-chat.sql).
export const PAUSE = 5;
