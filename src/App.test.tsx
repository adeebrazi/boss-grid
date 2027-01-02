import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { preload } from './lib/catalogue';
import { PAGES } from './lib/seo';
import { townHallArt } from './lib/townhall';

// Who is signed in; nobody unless a test says so.
const session = vi.hoisted(() => ({ auth: { loading: false, user: null as null | { id: string; email: string; name: string }, role: 'visitor' } }));

// The live database is replaced by these rows.
function profile(name: string, townHall: number, screenshots: string[]) { return {
  reference: name, token: name, name: 'SecretName', townHall, xp: 1, warStars: 0, items: [], screenshots,
  checks: { sellerRegistration: true, evidenceReview: false, ownership: false }, available: false, price: townHall === 16 ? 13000 : null,
}; }

const listedClans = vi.hoisted(() => [] as unknown[]); // seller clans, empty unless a test adds one
const google = vi.hoisted(() => vi.fn(async () => null)); // called with the page to come back to

vi.mock('./lib/supabase', async (original) => {
  const rows: Record<string, unknown[]> = {
    catalogue: [profile('Alpha', 16, ['a.png']), profile('Bravo', 15, ['b.png', 'b2.png']), profile('Hidden', 16, [])],
    catalogue_waiting: [{ town_hall: 13, waiting: 2 }],
    clans: [],
    clan_catalogue: listedClans,
  };
  return {
    ...(await original<typeof import('./lib/supabase')>()),
    useAuth: () => session.auth,
    signInWithGoogle: google,
    supabase: {
      rpc: async () => ({ data: [], error: null }),
      from: (table: string) => ({ select: () => Object.assign(Promise.resolve({ data: rows[table], error: null }), { order: async () => ({ data: rows[table], error: null }), eq: () => ({ maybeSingle: async () => ({ data: null, error: null }), order: async () => ({ data: [], error: null }) }) }) }),
    },
  };
});

function stubApiFetch() {
  const profiles = [profile('Alpha', 16, ['a.png']), profile('Bravo', 15, ['b.png', 'b2.png']), profile('Hidden', 16, [])];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('/api/v1/catalogue')) return Response.json({ profiles, waiting: { 13: 2 } });
    if (url.startsWith('/api/v1/clans')) return Response.json({ listedClans, teamClans: [] });
    if (url.startsWith('/api/v1/sellers')) return Response.json([]);
    if (url.startsWith('/api/v1/admin/gate/status')) return Response.json({ unlocked: true });
    return Response.json({}, { status: 404 });
  });
}

function visit(path: string) {
  stubApiFetch();
  window.history.pushState({}, '', path);
  return render(<App />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.auth = { loading: false, user: null, role: 'visitor' };
  localStorage.clear();
  listedClans.length = 0;
});

describe('catalogue', () => {
  it('filters by Town Hall and hides profiles without screenshots', async () => {
    visit('/accounts?th=16');
    expect(await screen.findByText('Alpha')).toBeTruthy();
    expect(screen.queryByText('Bravo')).toBeNull();
    expect(screen.queryByText('SecretName')).toBeNull(); // the in-game name is never shown
    expect(screen.queryByText('Hidden')).toBeNull();
    expect(screen.getByText(/2 awaiting screenshots/)).toBeTruthy();
  });

  it('loads small pictures on cards and thumbnails, and the full one only where people look closely', async () => {
    visit('/accounts?th=16');
    await screen.findByText('Alpha');
    expect(document.querySelector('.acc-card .banner')!.getAttribute('src')).toBe('/img/a.png?small');
    cleanup();
    visit('/accounts/Bravo');
    expect((await screen.findByAltText('Screenshot 1 of Bravo')).getAttribute('src')).toBe('/img/b.png');
    expect(document.querySelector('.gallery-strip img')!.getAttribute('src')).toBe('/img/b.png?small');
  });

  it('says screenshots are pending for an empty Town Hall', async () => {
    visit('/accounts?th=13');
    expect(await screen.findByText('Screenshots are pending for Town Hall 13.')).toBeTruthy();
  });

  it('shows the three checks separately, the price and a screenshot preview', async () => {
    session.auth = { loading: false, user: { id: 'u', email: 'u@example.test', name: 'U' }, role: 'buyer' };
    visit('/accounts/Alpha');
    expect(await screen.findByText('Seller registration: confirmed')).toBeTruthy();
    expect(screen.getByText('Evidence review: not confirmed')).toBeTruthy();
    expect(screen.getByText('Ownership verification: not confirmed')).toBeTruthy();
    expect(screen.getByText('₹13,000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge screenshot' }));
    expect(screen.getByAltText(/enlarged/)).toBeTruthy();
  });

  it('asks a visitor to sign in before showing a price, and offers a share link', async () => {
    visit('/accounts/Alpha');
    const link = await screen.findByRole('link', { name: 'Sign in to see the price' });
    expect(link.getAttribute('href')).toBe('/login');
    expect(screen.queryByText('₹13,000')).toBeNull();
    const written = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText: written } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy a link to Alpha' }));
    expect(written).toHaveBeenCalledWith(`${window.location.origin}/accounts/Alpha`);
  });

  it('shows a clan the way it shows an account: card, own page, price when signed in, share link', async () => {
    listedClans.push({ id: 3, token: 'BGCLAN', level: 20, league: 'Gold League I', members: 40, note: '', items: [], screenshots: ['c.jpg'], price: 1300, available: true, checks: { sellerRegistration: true, evidenceReview: true, ownership: false } });
    session.auth = { loading: false, user: { id: 'u', email: 'u@example.test', name: 'U' }, role: 'buyer' };
    visit('/clans');
    expect((await screen.findByRole('link', { name: 'View BGCLAN' })).getAttribute('href')).toBe('/clans/BGCLAN');
    expect(screen.getByText('₹1,300')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button').find((b) => /wishlist/i.test(b.getAttribute('aria-label') ?? ''))!);
    expect(screen.getByRole('link', { name: 'View BGCLAN' })).toBeTruthy(); // a button on the card does its own job only
    fireEvent.click(screen.getByText('₹1,300')); // anywhere else on the card opens it
    expect(await screen.findByText('Evidence review: confirmed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enlarge screenshot' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy token' })).toBeTruthy();
    const written = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText: written } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy a link to BGCLAN' }));
    expect(written).toHaveBeenCalledWith(`${window.location.origin}/clans/BGCLAN`);
  });

  it('treats odd addresses calmly: unknown pages are 404, unknown listings say so, case and a trailing slash do not matter', async () => {
    visit('/accounts/Alpha/extra');
    expect(await screen.findByText('Page not found')).toBeTruthy();
    cleanup();
    visit('/accounts/NOPE');
    expect(await screen.findByText('Account not found')).toBeTruthy();
    cleanup();
    visit('/clans/NOPE');
    expect(await screen.findByText('Clan not found')).toBeTruthy();
    cleanup();
    visit('/Clans/');
    expect(await screen.findByText('Clash of Clans clans for sale')).toBeTruthy();
    cleanup();
    session.auth = { loading: false, user: { id: 'u', email: 'u@example.test', name: 'U' }, role: 'buyer' };
    visit('/admin');
    expect(await screen.findByText('Management access required')).toBeTruthy();
  });

  it('saves a listing to the wishlist with the heart and lists it there, with a count in the top bar', async () => {
    visit('/accounts');
    const heart = await screen.findByRole('button', { name: 'Add Alpha to wishlist' });
    fireEvent.click(heart);
    expect(screen.getByRole('button', { name: 'Remove Alpha from wishlist' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: 'Wishlist, 1 item(s)' })).toBeTruthy();
    cleanup();
    visit('/wishlist');
    expect(await screen.findByText('Alpha')).toBeTruthy();
    expect(screen.queryByText('Bravo')).toBeNull();
  });

  it('names the contact buttons Contact Seller and Contact Support, and tells the delivery time', async () => {
    visit('/accounts/Alpha');
    expect(await screen.findByRole('link', { name: 'Contact Seller' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Contact Support' })).toBeTruthy();
    expect(screen.getByText('12 to 24 hrs after we receive the payment.')).toBeTruthy();
  });

  it('has no checkout', async () => {
    visit('/checkout');
    expect(await screen.findByText('Page not found')).toBeTruthy();
  });

  it('lists no sample accounts or clans', async () => {
    visit('/accounts/DEMO1');
    expect(await screen.findByText('Account not found')).toBeTruthy();
    cleanup();
    visit('/clans');
    expect(await screen.findByText('No clan listings are published yet.')).toBeTruthy();
  });

  it('asks signed-out visitors to sign in before chatting, ordering or administering', async () => {
    for (const path of ['/chat', '/chat/4839201', '/orders', '/settings']) {
      visit(path);
      expect(await screen.findByText('Sign in to continue')).toBeTruthy();
      cleanup();
    }
    visit('/admin');
    expect(await screen.findByText('Management Portal')).toBeTruthy();
  });

  it('explains selling to visitors, with every way to sign in, and never to someone whose session is still being checked', async () => {
    visit('/sell');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sell your Clash of Clans account' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeTruthy();
    cleanup();
    localStorage.setItem('firebase:authUser:test', '{}'); // a sign-in is stored on this device
    session.auth = { loading: true, user: null, role: 'visitor' };
    visit('/sell');
    expect(screen.getByText('Checking your session…')).toBeTruthy();
  });

  it('offers an email alert, already filled in, when nothing matches or an account is gone', async () => {
    visit('/accounts?th=12&max=4500');
    expect(await screen.findByText('No account matches these filters.')).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Town Hall' }) as HTMLSelectElement).value).toBe('12');
    expect((screen.getByRole('combobox', { name: 'Budget' }) as HTMLSelectElement).value).toBe('5000');
    cleanup();
    visit('/accounts/NOPE');
    expect(await screen.findByRole('button', { name: 'Email me' })).toBeTruthy();
  });

  it('gives each Town Hall its own page: its accounts, its highest hero levels, and an alert for it', async () => {
    visit('/accounts/th16');
    expect(await screen.findByText('Alpha')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Town Hall 16 accounts' })).toBeTruthy();
    expect(screen.queryByText('Bravo')).toBeNull();
    expect(screen.getByText('Archer Queen 95')).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Town Hall' }) as HTMLSelectElement).value).toBe('16');
    expect(screen.getByRole('link', { name: 'Town Hall 15 (1)' }).getAttribute('href')).toBe('/accounts/th15');
  });

  it('draws an account at once when it was loaded before the app started, instead of grey boxes', async () => {
    stubApiFetch();
    await preload('/accounts/Alpha');
    visit('/accounts/Alpha');
    expect(screen.getByRole('heading', { level: 1, name: 'TH16 account Alpha' })).toBeTruthy(); // the first draw: nothing is awaited
  });

  it('adds accounts to a cart that never offers payment', async () => {
    visit('/accounts?th=16');
    fireEvent.click(await screen.findByRole('button', { name: 'Add Alpha to cart' }));
    fireEvent.click(screen.getByRole('link', { name: 'Cart, 1 item(s)' }));
    expect(await screen.findByRole('link', { name: 'Alpha' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /pay|buy|checkout/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alpha from cart' }));
    expect(screen.getByText(/Your cart is empty/)).toBeTruthy();
  });

  it('picks Town Hall art by level', () => {
    expect(townHallArt(7)).toBe('/townhall/th-07.webp');
    expect(townHallArt(19)).toBe('/townhall/th-19.webp');
    expect(townHallArt(20)).toBeNull();
  });
});

describe('signing in', () => {
  it('sends anyone who signs in or registers to the home page', async () => {
    session.auth = { loading: false, user: { id: 'u', email: 'boss@test.local', name: 'Boss' }, role: 'super_admin' };
    visit('/register?next=%2Fsell');
    expect(await screen.findByText('Enter The Grid')).toBeTruthy();
    expect(window.location.pathname).toBe('/');
    cleanup();
    visit('/settings');
    expect(await screen.findByText('Profile and settings')).toBeTruthy();
    expect(screen.getByText('Super admin')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Profile' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /^Admin panel/ })).toBeNull(); // staff portal lives at /admin, separate from buyer settings
    expect(screen.getByRole('button', { name: 'Change password' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
    session.auth = { loading: false, user: null, role: 'visitor' };
  });

  // An email about a chat opens that chat, also for someone who has to sign in first. Every other page keeps landing on the home page.
  it('goes on to the chat someone came for once they have signed in, and to the home page from anywhere else', async () => {
    const user = { id: 'u', email: 'u@example.test', name: 'U' };
    const press = (name: RegExp | string) => fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name }));
    for (const [path, lands] of [['/chat/4839201', '/chat/4839201'], ['/chat?team=1', '/chat/team'], ['/orders', '/']]) {
      const view = visit(path);
      fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Google' }));
      expect(google, path).toHaveBeenLastCalledWith(lands);
      press('Log in with email');
      press('New here? Register'); // changing between the two forms does not lose it
      press('Already registered? Log in');
      expect(window.location.pathname).toBe('/login');
      fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
      expect(google, path).toHaveBeenLastCalledWith(lands);
      session.auth = { loading: false, user, role: 'buyer' };
      view.rerender(<App />);
      expect(window.location.pathname, path).toBe(lands);
      cleanup();
      session.auth = { loading: false, user: null, role: 'visitor' };
    }
  });

  it('never sends the code of an earlier sign-in back to Google', async () => {
    visit('/chat/4839201?code=used'); // what the address looks like just after a sign-in
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with Google' }));
    expect(google).toHaveBeenLastCalledWith('/chat/4839201');
  });

  it('leads every way to the team to the same place', async () => {
    visit('/accounts/Alpha');
    expect((await screen.findByRole('link', { name: 'Contact Support' })).getAttribute('href')).toBe('/chat/team');
    expect(screen.getAllByRole('link', { name: 'Chat with the team' }).map((a) => a.getAttribute('href'))).toEqual(['/chat/team']); // in the footer
    cleanup();
    visit('/support');
    expect(new Set((await screen.findAllByRole('link', { name: 'Chat with the team' })).map((a) => a.getAttribute('href')))).toEqual(new Set(['/chat/team']));
    fireEvent.click(screen.getByRole('button', { name: 'Contact us' }));
    expect(screen.getByRole('menuitem', { name: 'Chat with the team' }).getAttribute('href')).toBe('/chat/team');
  });

  it('offers Register in the bar, and email with password to log in', async () => {
    visit('/login');
    expect(screen.getAllByRole('link', { name: 'Register' }).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.queryByLabelText('Name')).toBeNull();
  });
});

describe('WhatsApp support', () => {
  it('is switched off: no page, search text or link offers it, and people are sent to the chat', async () => {
    visit('/support');
    await screen.findByRole('heading', { name: 'Complaints' });
    fireEvent.click(screen.getByRole('button', { name: 'Contact us' }));
    expect(screen.getByRole('menuitem', { name: 'Chat with the team' })).toBeTruthy();
    const all = { page: document.body.innerHTML, search: JSON.stringify(PAGES), 'index.html': readFileSync('index.html', 'utf8') };
    for (const [where, text] of Object.entries(all)) expect(/whats ?app|wa\.me|88895/i.test(text), where).toBe(false);
  });
});

describe('payment policies', () => {
  // Online payments are currently off until configured in server/.env (CASHFREE_MODE / PAYPAL_MODE).
  const live = false;

  it('says above the menu of every page that online payments are coming soon, until Cashfree or PayPal is live', () => {
    for (const page of ['/', '/chat', '/no-such-page']) { // open to all, for signed-in people, and the 404 page
      visit(page);
      const line = screen.queryByText('Online payments are coming soon');
      // failing after a mode went live? Take the line out of Shell in src/App.tsx, and .top-note out of src/index.css
      expect(!!line, page).toBe(!live);
      if (line) expect(line.compareDocumentPosition(screen.getByRole('banner')) & Node.DOCUMENT_POSITION_FOLLOWING, page).toBeTruthy();
      cleanup();
    }
  });

  it('says in the FAQ how to pay: the details come in the chat from the team, and never to a seller directly', async () => {
    visit('/');
    const answer = (await screen.findByText('Can I buy and pay on this website?')).closest('details')!.querySelector('p')!.textContent;
    expect(answer).toMatch(/^Yes\..*team sends you the payment details in your chat/);
    expect(answer).toMatch(/never pay a seller directly/i);
    // failing after a mode went live? Say in the answer how to pay on the website (commit d8b31a2 has the words, src/components/sections/Info.tsx)
    expect(/coming soon/.test(answer!)).toBe(!live);
  });

  it('shows the refund and delivery policies that payment companies ask for, linked from the footer', async () => {
    visit('/refund-policy');
    expect(await screen.findByRole('heading', { level: 1, name: 'Refund and cancellation policy' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Delivery policy' }).length).toBeGreaterThan(0);
    expect(screen.getByText(/We start your refund within 5 working days of cancelling the order/)).toBeTruthy();
    cleanup();
    visit('/delivery-policy');
    expect(await screen.findByRole('heading', { level: 1, name: 'Delivery policy' })).toBeTruthy();
    // the same promise as the Delivery time button on every listing
    expect(screen.getByText(/12 to 24 hours after we receive your payment/)).toBeTruthy();
  });

  it('says on the Support page who runs BOSS GRID, and who answers complaints and how fast', async () => {
    visit('/support');
    expect(await screen.findByText(/BOSS GRID is run by Aayush Agrawal/)).toBeTruthy();
    expect(screen.getByText(/Aayush Agrawal handles complaints.*confirm your complaint within 48 hours, reply within 5 business days and settle it within one month/)).toBeTruthy();
  });

  it('says on the Privacy page what a payment and a picture in a chat show us, and how long orders are kept', async () => {
    visit('/privacy');
    expect(await screen.findByText(/never receives your card number, CVV or PIN.*shows us who sent it.*payment reference/)).toBeTruthy();
    expect(screen.getByText(/Only the people in a chat and the BOSS GRID team can open the pictures sent in it/)).toBeTruthy();
    expect(screen.getByText(/records of orders for 10 years/)).toBeTruthy();
  });

  it('explains payments by hand, and names Cashfree only once it is live', async () => {
    // Cashfree is currently off until configured in server/.env (CASHFREE_MODE).
    const cashfree = false;
    for (const page of ['/escrow', '/terms', '/privacy']) {
      visit(page);
      await screen.findByRole('heading', { level: 1 });
      // failing after Cashfree went live? Commit 100874e has the words for paying through Cashfree and PayPal on these three pages
      expect(/cashfree/i.test(document.body.textContent!), page).toBe(cashfree);
      if (page !== '/privacy') expect(document.body.textContent, page).toMatch(/UPI or bank transfer/);
      cleanup();
    }
  });

  it('names Razorpay on no public page, since payments no longer go through it', async () => {
    for (const page of ['/', '/escrow', '/terms', '/privacy', '/refund-policy', '/delivery-policy', '/how-it-works', '/support', '/about']) {
      visit(page);
      await screen.findByRole('heading', { level: 1 });
      expect(document.body.textContent, page).not.toMatch(/razorpay/i);
      cleanup();
    }
  });
});
