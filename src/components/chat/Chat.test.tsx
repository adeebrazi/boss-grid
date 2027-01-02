import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import type { Role } from '../../lib/supabase';
import ChatPage from '../../pages/ChatPage';
import Admin from '../admin/Admin';
import DialogHost from '../layout/DialogHost';
import SupportButton from '../layout/SupportButton';
import Chat from './Chat';

const { rpc, rows, me, CHAT, photos } = vi.hoisted((rows: Record<string, unknown> = {}) => ({
  photos: {
    toJpeg: vi.fn<(file: Blob, max?: number) => Promise<Blob>>(async () => new Blob(['small'])),
    uploadChatPhoto: vi.fn<(name: string, jpeg: Blob) => Promise<{ data: null; error: { message: string } | null }>>(async () => ({ data: null, error: null })),
    chatPhoto: vi.fn<(name: string) => Promise<{ data: Blob | null; error: { message: string } | null }>>(async () => ({ data: new Blob(['jpg']), error: null })),
  },
  me: { role: 'buyer' as Role }, // who opens the Chat page; their id is 'u'
  // null from send_message: the chat delivered it; null from chat_payment: nothing is left to pay in that chat
  rpc: vi.fn(async (name: string): Promise<{ data: unknown; error: unknown }> => ({ data: name in rows ? rows[name] : ['send_message', 'chat_payment'].includes(name) ? null : [], error: null })),
  rows, // what each other table or database function answers
  // an open chat between a buyer and a seller, who have not invited the team
  CHAT: { id: 5, user_id: 'buyer', listing_id: 9, status: 'open', flagged: false, closed_at: null, user_unread: 0, staff_unread: 0, seller_unread: 0, updated_at: '2026-12-22T10:00:00Z', team_invited: false },
}));
vi.mock('../../lib/supabase', async (original) => {
  const from = (table: string) => {
    const answer = { data: rows[table] ?? (table === 'conversations' ? [CHAT] : []), error: null };
    const q: Record<string, unknown> = { then: (done: (v: typeof answer) => unknown) => Promise.resolve(answer).then(done) };
    for (const name of ['select', 'order', 'eq', 'neq', 'limit', 'or']) q[name] = () => q;
    return q;
  };
  return { ...(await original<typeof import('../../lib/supabase')>()), supabase: { rpc, from } };
});
vi.mock('../../lib/photos', async (original) => ({ ...(await original<typeof import('../../lib/photos')>()), ...photos }));
URL.createObjectURL = () => 'blob:picture'; // jsdom has neither
URL.revokeObjectURL = () => {};
vi.mock('../auth/RequireUser', () => ({
  default: ({ children }: { children: (auth: object) => ReactNode }) => children({ user: { id: 'u', name: 'U', email: 'u@x.in' }, role: me.role }),
}));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); [rpc, ...Object.values(photos)].forEach((f) => f.mockReset()); for (const table of Object.keys(rows)) delete rows[table]; });

// opens a page at an address, with the routes of src/App.tsx; address() says where the browser is now
const Address = () => <output aria-label="Address">{useLocation().pathname}</output>;
const address = () => screen.getByLabelText('Address').textContent;
const show = (path: string, page: ReactNode) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/chat/:id?" element={page} /><Route path="/admin/:tab?/:id?" element={page} /><Route path="/settings" element={page} /></Routes>
    <Address />
  </MemoryRouter>,
);
const row = (name: RegExp) => screen.findByRole('link', { name }); // a chat in the list

async function openChat(role: Role) {
  show('/chat', <Chat userId="u" staff superAdmin={role === 'super_admin'} base="/chat" />);
  fireEvent.click(await row(/Buyer and seller/));
}

it('lets a super admin reply in a buyer and seller chat from the Admin panel, without an invite', async () => {
  await openChat('super_admin');
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Can I help?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('send_message', { p_id: 5, p_body: 'Can I help?' }));
});

it('shows other admins that chat to read only, until the team is invited', async () => {
  await openChat('admin');
  expect(screen.getByText(/You can read and close it/)).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
});

const OFFER = { id: 2, conversation_id: 5, sender_id: 'buyer', from_staff: false, body: 'Price offer', created_at: '2026-12-22T10:00:00Z', offer_amount: 13000, offer_status: 'pending' };
async function openOwnChat(userId: string, role: RegExp) {
  show('/chat', <Chat userId={userId} />);
  fireEvent.click(await row(role));
}

it('shows the seller what they receive from an offer, before they accept it', async () => {
  rows.listings = [{ id: 9 }];
  rows.messages = [{ ...OFFER, id: 1, offer_amount: 11700, offer_status: 'declined' }, OFFER];
  await openOwnChat('seller', /You are selling/);
  expect((await screen.findByText(/The buyer pays this\. You receive/)).textContent).toContain('₹10,000'); // one line only: nothing on the declined offer
  expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
});

it('shows the seller what they receive while they type their own offer', async () => {
  rows.listings = [{ id: 9 }];
  await openOwnChat('seller', /You are selling/);
  fireEvent.click(await screen.findByRole('button', { name: 'Make a price offer' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Offer amount in rupees' }), { target: { value: '12000' } });
  expect(screen.getByText(/The buyer pays this\. You receive/).textContent).toContain('₹9,230');
});

it('does not show the buyer the seller\'s share', async () => {
  rows.messages = [OFFER];
  await openOwnChat('buyer', /You are buying/);
  await screen.findByText('₹13,000');
  fireEvent.click(screen.getByRole('button', { name: 'Make a price offer' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Offer amount in rupees' }), { target: { value: '12000' } });
  expect(screen.queryByText(/You receive/)).toBeNull();
});

it('asks before it deletes a chat, and says that an order made from it stays', async () => {
  render(<DialogHost />);
  await openOwnChat('buyer', /You are buying/);
  fireEvent.click(screen.getByText('Delete now'));
  expect(await screen.findByText(/An order made from it stays/)).toBeTruthy();
  expect(rpc).not.toHaveBeenCalledWith('delete_chat', expect.anything());
  fireEvent.click(screen.getByRole('button', { name: 'Delete chat' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('delete_chat', { p_id: 5 }));
  await waitFor(() => expect(address()).toBe('/chat'));
});

// a deal between two others, a closed one, a member's question to the team, and u's own question
const CHATS = [
  CHAT,
  { ...CHAT, id: 6, user_id: 'someone', listing_id: 8, status: 'closed', closed_at: '2026-12-01T10:00:00Z' },
  { ...CHAT, id: 7, user_id: 'member', listing_id: null },
  { ...CHAT, id: 8, user_id: 'u', listing_id: null },
];
function openPage(role: Role, path = '/chat') {
  me.role = role;
  show(path, <ChatPage />);
}

it('shows the team every chat on the Chat page, closed and support chats too, and everyone else only their own', async () => {
  rows.conversations = CHATS;
  for (const role of ['super_admin', 'admin'] as const) {
    openPage(role);
    expect(await screen.findAllByRole('link', { name: /Buyer and seller/ })).toHaveLength(2);
    expect(await row(/Buyer and seller · closed/)).toBeTruthy();
    expect(await row(/A member asked the team/)).toBeTruthy();
    expect(await row(/Help and questions/)).toBeTruthy(); // their own, as its member
    cleanup();
  }
  openPage('buyer');
  await row(/Help and questions/);
  expect(screen.queryByRole('link', { name: /Buyer and seller|A member asked the team/ })).toBeNull();
});

it('gives every chat its own address: an email can open it, the list leads to it, and the arrow goes back to the list', async () => {
  rows.conversations = CHATS;
  me.role = 'super_admin';
  show('/chat/7', <ChatPage key="p" />);
  expect(await within(screen.getByRole('region', { name: 'Messages' })).findByText(/#7$/)).toBeTruthy(); // the number once: in the name of the chat
  expect((await row(/A member asked the team/)).getAttribute('aria-current')).toBe('page');
  fireEvent.click(await row(/· closed/));
  expect(address()).toBe('/chat/6');
  expect(await screen.findByText(/· chat #6/)).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Back to chats' }));
  expect(address()).toBe('/chat');
  expect(screen.getByText(/^Pick a chat/)).toBeTruthy();
  cleanup();
  // Confirm /admin/chats no longer lives inside the Directory tab bar
  show('/admin/chats', <Admin key="a" userId="u" role="super_admin" />);
  expect(screen.queryByRole('link', { name: 'chats' })).toBeNull();
});

it('says so when the chat of a link is gone or is not theirs, but not before the chats are loaded', async () => {
  rows.conversations = CHATS;
  openPage('buyer', '/chat/999');
  expect(screen.queryByText(/This chat was deleted/)).toBeNull();
  expect(await screen.findByText(/This chat was deleted, or it belongs to another account/)).toBeTruthy();
});

it('leads "Chat with the team" to the chat they have open with it, for a super admin too, and from the links in older emails', async () => {
  rows.conversations = CHATS;
  for (const role of ['buyer', 'super_admin'] as const) {
    for (const path of ['/chat/team', '/chat?team=1']) {
      openPage(role, path);
      expect(await screen.findByText(/· chat #8$/)).toBeTruthy();
      await waitFor(() => expect(address()).toBe('/chat/8'));
      cleanup();
    }
  }
  rows.chat_archive = [{ conversation_id: 8 }]; // put away earlier: it is still their chat with the team
  openPage('buyer', '/chat/team');
  expect(await screen.findByText(/· chat #8$/)).toBeTruthy();
});

it('starts a chat with the team only when something is written, so the team gets no empty ones', async () => {
  for (const role of ['buyer', 'super_admin'] as const) {
    rows.conversations = CHATS.slice(0, 3);
    openPage(role);
    fireEvent.click(await screen.findByRole('link', { name: 'Chat with the team' }));
    expect(address()).toBe('/chat/team');
    expect(await screen.findByText(/Write your question below/)).toBeTruthy();
    expect(screen.queryByLabelText('Chat options')).toBeNull(); // nothing to close or delete yet
    expect(screen.queryByText(/· chat #/)).toBeNull();
    rows.send_message = 'Phone numbers are not allowed.';
    await say('call me');
    expect([address(), box().value]).toEqual(['/chat/team', 'call me']); // refused: they can correct it
    cleanup();

    openPage(role, '/chat/team');
    await screen.findByText(/Write your question below/);
    delete rows.send_message;
    rows.conversations = CHATS; // the database made chat 8 for it
    await say('My order is stuck');
    expect(rpc).toHaveBeenCalledWith('send_message', { p_id: null, p_body: 'My order is stuck' });
    await waitFor(() => expect(address()).toBe('/chat/8'));
    expect(rpc).not.toHaveBeenCalledWith('start_chat', expect.anything());
    cleanup();
  }
});

it('lists archived chats on the profile page as links to their own address', async () => {
  rows.conversations = CHATS;
  rows.chat_archive = [{ conversation_id: 8 }];
  show('/settings', <Chat userId="u" archived />);
  expect((await row(/Help and questions/)).getAttribute('href')).toBe('/chat/8');
  expect(screen.queryByRole('region', { name: 'Messages' })).toBeNull();
});

it('lets a super admin answer in a closed chat, and says that the answer opens it again', async () => {
  rows.conversations = CHATS;
  openPage('super_admin', '/chat/6');
  expect(await screen.findByText(/Your reply opens it again/)).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Can I still help?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('send_message', { p_id: 6, p_body: 'Can I still help?' }));
});

it('shows all chats on the dedicated Chat page for a super admin, and keeps a closed one read-only for other admins', async () => {
  rows.conversations = CHATS;
  show('/chat', <Chat userId="u" staff superAdmin base="/chat" start="all" />);
  expect(await row(/· closed/)).toBeTruthy();
  cleanup();
  show('/chat', <Chat userId="u" staff superAdmin={false} base="/chat" start="open" />);
  fireEvent.click(await screen.findByRole('button', { name: 'open' })); // pressed at first; pressing it again shows closed ones too
  fireEvent.click(await row(/· closed/));
  expect(screen.getByText('This chat is closed.')).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
});

it("keeps the seller's tools when a super admin opens a chat about their own listing, on the Chat page and in the Admin panel", async () => {
  rows.listings = [{ id: 9 }];
  rows.messages = [OFFER];
  for (const open of [() => openPage('super_admin'), () => show('/admin/chats', <Chat userId="u" staff superAdmin base="/admin/chats" />)]) {
    open();
    fireEvent.click(await row(/You are selling/));
    expect(await screen.findByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(screen.getByText(/The buyer pays this\. You receive/)).toBeTruthy();
    cleanup();
  }
});

it('still lets a super admin ask about a listing from its page', async () => {
  rows.start_chat = 5;
  openPage('super_admin', '/chat?listing=BG123');
  fireEvent.click(await screen.findByRole('button', { name: 'Ask about BG123' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('start_chat', { p_token: 'BG123' }));
  await waitFor(() => expect(address()).toBe('/chat/5'));
});

// u sells listing 9 and is asking about listing 7
const KINDS = [...CHATS, { ...CHAT, id: 10, user_id: 'u', listing_id: 7 }];
const listed = () => screen.getAllByRole('listitem').map((row) => row.querySelector('small')?.textContent);
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

it('sorts the chats into Buying, Selling and Support tabs, for members and for super admins', async () => {
  rows.conversations = KINDS;
  rows.listings = [{ id: 9 }];
  openPage('super_admin');
  await row(/You are selling/);
  expect(listed()).toHaveLength(5);
  press(/^Buying/i);
  expect(listed()).toEqual(['Buyer and seller · closed', 'You are buying']); // a deal between two others is one of these
  press(/^Selling/i);
  expect(listed()).toEqual(['You are selling']);
  press(/^Support/i);
  expect(listed()).toEqual(['A member asked the team', 'Help and questions']);
  press(/^All/i);
  expect(listed()).toHaveLength(5);
  cleanup();
  openPage('buyer');
  await row(/You are selling/);
  press(/^Buying/i);
  expect(listed()).toEqual(['You are buying']);
  press(/^Support/i);
  expect(listed()).toEqual(['Help and questions']);
});

it('says on each tab how many of its chats have something new, so a filter hides no message', async () => {
  rows.conversations = KINDS.map((c) => (c.id === 5 ? { ...c, seller_unread: 3 } : c.id === 7 ? { ...c, staff_unread: 1 } : c));
  rows.listings = [{ id: 9 }];
  openPage('super_admin');
  await row(/You are selling/);
  const names = ['All', 'Buying', 'Selling', 'Support'].map((n) => screen.getByRole('button', { name: new RegExp(`^${n}`, 'i') }).textContent?.toLowerCase());
  expect(names).toEqual(['all', 'buying', 'selling1 unread', 'support1 unread']);
});

it('narrows a tab to its unread, open or flagged chats, and shows all of them when that is pressed again', async () => {
  rows.conversations = KINDS.map((c) => (c.id === 7 ? { ...c, staff_unread: 1 } : c));
  openPage('super_admin');
  await row(/A member asked the team/);
  press(/^Support/i);
  press('unread');
  expect(listed()).toEqual(['A member asked the team']);
  press('unread');
  expect(listed()).toEqual(['A member asked the team', 'Help and questions']);
});

it('calls the person who asked the team a member, not a buyer', async () => {
  rows.conversations = CHATS;
  rows.messages = [{ ...OFFER, conversation_id: 7, sender_id: 'member', body: 'I need help', offer_amount: null, offer_status: null }];
  openPage('super_admin', '/chat/7');
  await screen.findByText('I need help');
  expect(screen.getByText('Member')).toBeTruthy();
  expect(screen.queryByText('Buyer')).toBeNull();
});

it('gives the team no button that shares a phone number or an email address', async () => {
  await openChat('super_admin');
  expect(screen.getByRole('textbox', { name: 'Message' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /whatsapp|email/i })).toBeNull();
  expect(screen.getByText(/no phone numbers, email addresses, links/)).toBeTruthy();
});

// types a message in the open chat and presses Enter
const box = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
const say = async (text: string) => {
  fireEvent.change(box(), { target: { value: text } });
  await act(async () => { fireEvent.keyDown(box(), { key: 'Enter' }); });
};
const sent = () => rpc.mock.calls.filter(([name]) => name === 'send_message').length;

it('turns Send into a countdown from 5 after each message, and sends nothing more until it ends', async () => {
  await openOwnChat('buyer', /You are buying/);
  vi.useFakeTimers();
  await say('Hi');
  expect(box().value).toBe('');
  const invalid = vi.fn(); // the browser's "Please fill out this field"
  box().addEventListener('invalid', invalid);
  await say('');
  expect(invalid).not.toHaveBeenCalled();
  for (const left of [5, 4, 3, 2, 1]) {
    const timer = screen.getByRole('button', { name: `Wait ${left} s` }) as HTMLButtonElement;
    expect([timer.textContent, timer.disabled]).toEqual([String(left), true]);
    await say('And one more thing');
    expect(box().value).toBe('And one more thing'); // it stays in the box
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }
  expect(sent()).toBe(1);
  expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  await say('And one more thing');
  expect(sent()).toBe(2);
});

it('lets a message that did not get through be sent again at once, and one that is on its way go out only once', async () => {
  await openOwnChat('buyer', /You are buying/);
  let answer: (result: { data: unknown; error: unknown }) => void = () => {};
  rpc.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
  await say('Hi');
  await say('Hi');
  expect(sent()).toBe(1);
  await act(async () => answer({ data: null, error: { message: 'offline' } }));
  expect(box().value).toBe('Hi');
  await say('Hi');
  expect(sent()).toBe(2);
});

it('keeps the floating contact buttons off the pages where they would cover the Send button of a chat', () => {
  for (const [path, shown] of [['/accounts', 1], ['/chat/5', 0], ['/admin/chats/5', 0]] as const) {
    render(<MemoryRouter initialEntries={[path]}><SupportButton /></MemoryRouter>);
    expect(screen.queryAllByRole('button', { name: 'Contact us' })).toHaveLength(shown);
    cleanup();
  }
});

// picks a picture for the open chat, as someone does with the picture button
const PICTURE = new File(['x'], 'shot.png', { type: 'image/png' });
const pick = async () => { await act(async () => { fireEvent.change(screen.getByLabelText('Add a picture'), { target: { files: [PICTURE] } }); }); };
const draft = () => screen.queryByRole('img', { name: 'Picture to send' });
const pressSend = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); }); };

it('lets anyone send a picture, with or without words, and uploads it only when they press Send', async () => {
  await openOwnChat('buyer', /You are buying/);
  await pick();
  expect(draft()).toBeTruthy();
  expect(photos.toJpeg).toHaveBeenCalledWith(PICTURE, 1600);
  expect(photos.uploadChatPhoto).not.toHaveBeenCalled();
  expect(box().required).toBe(false);
  await pressSend();
  const [name, jpeg] = photos.uploadChatPhoto.mock.calls[0];
  expect(name).toMatch(/^[0-9a-f-]{36}$/);
  expect(jpeg.size).toBe(5);
  expect(rpc).toHaveBeenCalledWith('send_message', { p_id: 5, p_body: '', p_image: name });
  expect(draft()).toBeNull();
  expect(box().required).toBe(true); // and an empty message is refused again
});

it('makes a heavy picture smaller, and says so when a file is not a picture', async () => {
  const refused = vi.spyOn(toast, 'error');
  await openOwnChat('buyer', /You are buying/);
  photos.toJpeg.mockResolvedValueOnce(new Blob([new Uint8Array(1024 * 1024 + 1)])); // the store takes 1 MB at most
  await pick();
  expect(photos.toJpeg).toHaveBeenLastCalledWith(PICTURE, 1000);
  fireEvent.click(screen.getByRole('button', { name: 'Remove the picture' }));
  expect(draft()).toBeNull();
  photos.toJpeg.mockRejectedValueOnce(new Error('not a picture'));
  await pick();
  expect(refused).toHaveBeenCalledWith('Could not read that picture. Try a JPEG or PNG.');
  expect(draft()).toBeNull();
});

it('keeps the picture for another try, and does not upload it twice', async () => {
  await openOwnChat('buyer', /You are buying/);
  await pick();
  photos.uploadChatPhoto.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
  await pressSend();
  expect(sent()).toBe(0);
  expect(draft()).toBeTruthy();
  vi.useFakeTimers();
  rpc.mockResolvedValueOnce({ data: 'Phone numbers are not allowed.', error: null }); // the words were refused
  await pressSend();
  expect(sent()).toBe(1);
  expect(draft()).toBeTruthy();
  for (let s = 0; s < 5; s++) await act(() => vi.advanceTimersByTimeAsync(1000));
  await pressSend();
  expect(sent()).toBe(2);
  expect(photos.uploadChatPhoto).toHaveBeenCalledTimes(2); // the one that failed, and the one that is used
  expect(draft()).toBeNull();
});

it('does not take a picture along into another chat', async () => {
  rows.conversations = [CHAT, { ...CHAT, id: 8, user_id: 'buyer', listing_id: null }];
  await openOwnChat('buyer', /You are buying/);
  await pick();
  fireEvent.change(box(), { target: { value: 'about this account' } });
  fireEvent.click(await row(/Help and questions/));
  expect([draft(), box().value]).toEqual([null, '']);
});

const picture = (id: number, sender_id: string, from_staff = false) => ({ ...OFFER, id, sender_id, from_staff, body: '', offer_amount: null, offer_status: null, image: `photo-${id}` });

it('opens pictures with the reader\'s own sign-in, and warns under those that are not from the team', async () => {
  rows.listings = [{ id: 9 }];
  rows.messages = [picture(1, 'seller'), picture(2, 'boss', true)];
  await openOwnChat('seller', /You are selling/);
  expect(await screen.findAllByRole('img', { name: 'Picture in this chat' })).toHaveLength(2);
  expect(photos.chatPhoto.mock.calls.map(([name]) => name).sort()).toEqual(['photo-1', 'photo-2']);
  expect(screen.queryByText(/Not from BOSS GRID/)).toBeNull(); // their own, and the team's
  cleanup();
  await openOwnChat('buyer', /You are buying/);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Open the picture' }))[0]);
  expect(screen.getByRole('button', { name: /Close/ })).toBeTruthy();
  expect(screen.getAllByText(/Not from BOSS GRID\. Never pay to a number or QR code in a picture/)).toHaveLength(1);
});

it('says when a picture could not be loaded, and tries again on a press', async () => {
  rows.messages = [picture(1, 'buyer')];
  photos.chatPhoto.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
  await openOwnChat('buyer', /You are buying/);
  fireEvent.click(await screen.findByRole('button', { name: /did not load/ }));
  expect(await screen.findByRole('img', { name: 'Picture in this chat' })).toBeTruthy();
});

// a super admin's payment card for orders 7 and 8; order 9 is unpaid too, but the card is not for it
const CARD = { ...OFFER, id: 30, sender_id: 'boss', from_staff: true, body: 'Payment details', offer_amount: null, offer_status: null, pay_via: 'upi', pay_orders: [7, 8] };
const DUE = [{ id: 7, token: 'A1', amount: 13000 }, { id: 8, token: 'A2', amount: 6500 }, { id: 9, token: 'A3', amount: 100 }];
const BANK = { account: '000011112222', ifsc: 'TEST0123456', holder: 'Test Holder', branch: 'Test Branch' }; // made up

it('shows the buyer the UPI ID a super admin sent, for exactly the orders it was sent for', async () => {
  rows.messages = [CARD];
  rows.chat_payment = { orders: DUE, upi: 'test@bank' };
  await openOwnChat('buyer', /You are buying/);
  expect(await screen.findByText('test@bank')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Copy upi id' })).toBeTruthy();
  expect(screen.getByText('₹19,500')).toBeTruthy();
  expect(screen.queryByText('₹100')).toBeNull();
  expect(screen.getByText(/send a screenshot of the payment here/i)).toBeTruthy();
});

it('shows the bank details with copy buttons, and loads the PayPal code only once', async () => {
  rows.messages = [{ ...CARD, pay_via: 'bank' }, { ...CARD, id: 31, pay_via: 'paypal' }];
  rows.chat_payment = { orders: DUE, bank: BANK, paypal: true };
  rows.pay_qr = 'data:image/jpeg;base64,AAAA';
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await openOwnChat('buyer', /You are buying/);
  for (const text of Object.values(BANK)) expect(await screen.findByText(text)).toBeTruthy();
  for (const what of ['Copy account number', 'Copy ifsc']) expect(screen.getByRole('button', { name: what })).toBeTruthy();
  expect((await screen.findByRole('img', { name: 'PayPal QR code' })).getAttribute('src')).toBe(rows.pay_qr);
  await act(() => vi.advanceTimersByTimeAsync(11000)); // two more looks at the chat
  expect(rpc.mock.calls.filter(([name]) => name === 'chat_payment').length).toBeGreaterThan(2);
  expect(rpc.mock.calls.filter(([name]) => name === 'pay_qr')).toEqual([['pay_qr', { p_id: 5 }]]);
});

it('keeps the newest message in view when the payment details arrive after it and make the card grow', async () => {
  rows.messages = [CARD, { ...OFFER, id: 31, body: 'Paid', offer_amount: null, offer_status: null }];
  let arrive!: (answer: { data: unknown; error: null }) => void;
  rpc.mockImplementation(async (name) => (name === 'chat_payment' ? new Promise((done) => { arrive = done; }) : { data: null, error: null }));
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(900); // jsdom measures nothing
  await openOwnChat('buyer', /You are buying/);
  const list = (await screen.findByText('Paid')).closest('ol')!;
  expect(list.scrollTop).toBe(900);
  list.scrollTop = 500; // where the newest message is once the card above it has grown
  await act(async () => arrive({ data: { orders: DUE, upi: 'test@bank' }, error: null }));
  expect(screen.getByText('test@bank')).toBeTruthy();
  expect(list.scrollTop).toBe(900);
});

it('tells the seller only that the buyer got payment details, and everyone when there is nothing left to pay', async () => {
  rows.listings = [{ id: 9 }];
  rows.messages = [CARD];
  await openOwnChat('seller', /You are selling/);
  expect(await screen.findByText(/BOSS GRID sent the buyer the details to pay by UPI/)).toBeTruthy();
  cleanup();
  await openOwnChat('buyer', /You are buying/);
  expect(await screen.findByText(/Nothing left to pay here/)).toBeTruthy();
});

it('does not say that nothing is left to pay when the database could not be asked', async () => {
  rows.messages = [CARD];
  rpc.mockImplementation(async (name) => (name === 'chat_payment' ? { data: null, error: { message: 'offline' } } : { data: [], error: null }));
  await openOwnChat('buyer', /You are buying/);
  expect(await screen.findByText(/Loading the payment details/)).toBeTruthy();
  expect(screen.queryByText(/Nothing left to pay/)).toBeNull();
});

it('lets a super admin send the details for the orders they pick', async () => {
  rows.chat_payment = { orders: DUE, upi: 'test@bank', bank: BANK };
  await openChat('super_admin');
  const bank = await screen.findByRole('button', { name: 'Bank transfer' }) as HTMLButtonElement;
  expect(bank.disabled).toBe(true); // which orders? the buyer said so in the chat
  expect(screen.queryByRole('button', { name: 'PayPal' })).toBeNull(); // no PayPal code saved
  fireEvent.click(screen.getByRole('checkbox', { name: /#8/ }));
  fireEvent.click(bank);
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('share_payment', { p_id: 5, p_via: 'bank', p_orders: [8] }));
});

it('needs no picking when there is one unpaid order, and says where to add the details when there are none', async () => {
  rows.chat_payment = { orders: [DUE[0]], upi: 'test@bank' };
  await openChat('super_admin');
  fireEvent.click(await screen.findByRole('button', { name: 'UPI' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('share_payment', { p_id: 5, p_via: 'upi', p_orders: [7] }));
  cleanup();
  rows.chat_payment = { orders: [DUE[0]] };
  await openChat('super_admin');
  expect(await screen.findByText(/A super admin adds them on the/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Orders tab' }).getAttribute('href')).toBe('/admin/orders');
});

it('lets every admin send the saved details in a chat with the team, and shows them what the buyer sees', async () => {
  rows.conversations = CHATS;
  rows.messages = [{ ...CARD, conversation_id: 7 }];
  rows.chat_payment = { orders: [DUE[0]], upi: 'test@bank' };
  openPage('admin', '/chat/7');
  expect(await screen.findByText('test@bank')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'UPI' }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('share_payment', { p_id: 7, p_via: 'upi', p_orders: [7] }));
});

it('gives an admin no payment buttons in a deal nobody invited the team to, and asks nothing about payments for members', async () => {
  rows.chat_payment = { orders: DUE, upi: 'test@bank' };
  await openChat('admin');
  await screen.findByText(/You can read and close it/);
  expect(screen.queryByRole('button', { name: 'UPI' })).toBeNull();
  cleanup();
  rpc.mockClear();
  rows.messages = [OFFER];
  await openOwnChat('buyer', /You are buying/);
  await screen.findByText('₹13,000');
  expect(rpc).not.toHaveBeenCalledWith('chat_payment', expect.anything());
});
