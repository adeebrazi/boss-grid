// Search-engine text for every public page. The Worker writes it into the page before it is sent,
// so search engines see it without running the app; the app reuses the same titles on navigation.
import { hallOf } from './halls';

export const SITE = 'https://market.bossgrid.in';
export type Meta = { title: string; description: string; image?: string; noindex?: boolean; crumbs?: [string, string][] }; // crumbs: name and path, shown above the title in search results

const HOME = 'Buy or sell a Clash of Clans account (COC ID) in India. Accounts and clans by Town Hall, with real screenshots, hero levels and war stars. Chat with the seller first.';
const P = (title: string, description: string, noindex = false): Meta => ({ title, description, noindex });

export const PAGES: Record<string, Meta> = {
  '/': P('Buy and sell Clash of Clans accounts in India · Boss Grid', HOME),
  '/accounts': P('Clash of Clans accounts for sale in India by Town Hall · Boss Grid', 'Clash of Clans accounts (COC IDs) for sale in India, sorted by Town Hall: hero levels, equipment, XP, war stars and real screenshots on each one.'),
  '/clans': P('Clash of Clans clans for sale in India · Boss Grid', 'Clash of Clans clans for sale in India: clan level, war league, members, Capital Hall and war wins, with screenshots of each clan.'),
  '/sellers': P('Clash of Clans account sellers and ratings · Boss Grid', 'Every seller on Boss Grid with what they listed, what they sold and how buyers rated them.'),
  '/sell': P('Sell your Clash of Clans account in India (COC ID) · Boss Grid', 'Sell your Clash of Clans account or clan in India. List your COC ID in a few minutes, set the price you want to receive and chat with buyers.'),
  '/alerts': P('Get an email when a Clash of Clans account is listed · Boss Grid', 'Pick a Town Hall and your budget. We email you the moment a Clash of Clans account that fits is listed. Free, and one tap stops it.'),
  '/how-it-works': P('How buying a Clash of Clans account works · Boss Grid', 'How Boss Grid works for buyers and sellers: listings, checks, chat with the seller and escrow, step by step.'),
  '/about': P('About Boss Grid and how listings are checked', 'Who runs Boss Grid and how every Clash of Clans listing is checked before it goes live.'),
  '/support': P('Support · Boss Grid', 'Get help from the Boss Grid team by chat or email.'),
  '/escrow': P('How escrow works · Boss Grid', 'Boss Grid holds the payment until the account is handed over, then pays the seller.'),
  '/refund-policy': P('Refund and cancellation policy · Boss Grid', 'When and how Boss Grid refunds a payment.'),
  '/delivery-policy': P('Delivery policy · Boss Grid', 'How a Clash of Clans account is handed over after payment on Boss Grid.'),
  '/payouts': P('Your payouts · Boss Grid', 'What a seller is paid for each sale.', true),
  '/privacy': P('Privacy policy · Boss Grid', 'How Boss Grid collects, uses and protects your information.'),
  '/terms': P('Terms of service · Boss Grid', 'The terms for using Boss Grid.'),
  '/login': P('Log in · Boss Grid', HOME, true),
  '/register': P('Register · Boss Grid', HOME, true),
  '/forgot-password': P('Forgot password · Boss Grid', HOME, true),
  '/reset-password': P('Set a new password · Boss Grid', HOME, true),
  '/chat': P('Chat · Boss Grid', HOME, true),
  '/orders': P('Orders · Boss Grid', HOME, true),
  '/settings': P('Profile and settings · Boss Grid', HOME, true),
  '/admin': P('Admin · Boss Grid', HOME, true),
  '/cart': P('Cart · Boss Grid', HOME, true),
  '/wishlist': P('Wishlist · Boss Grid', HOME, true),
};

// Detail pages before their data is known (the Worker fills in the specifics).
export function metaFor(path: string): Meta {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if (PAGES[clean]) return PAGES[clean];
  const [, kind, id = ''] = clean.split('/');
  if (['chat', 'admin', 'sell'].includes(kind)) return { ...PAGES[`/${kind}`], noindex: true }; // one chat, an Admin tab, a seller's own listing
  const name = decode(id);
  const th = kind === 'accounts' ? hallOf(name) : null;
  if (th) return { ...P(`TH${th} accounts for sale in India · Clash of Clans · Boss Grid`,
    `Town Hall ${th} Clash of Clans accounts for sale in India, with real screenshots, XP and hero levels. Chat with the seller, or get an email when the next TH${th} is listed.`),
    crumbs: [['Accounts', '/accounts'], [`Town Hall ${th}`, `/accounts/th${th}`]] };
  if (kind === 'accounts') return P(`Clash of Clans account ${name} · Boss Grid`, PAGES['/accounts'].description);
  if (kind === 'clans') return P(`Clash of Clans clan ${name} · Boss Grid`, PAGES['/clans'].description);
  if (kind === 'sellers') return P(`Seller ${name} · Boss Grid`, PAGES['/sellers'].description);
  return P('Boss Grid', HOME, true);
}

// an address can hold a broken % code, which would otherwise stop the whole page
export const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function headTags(path: string, m: Meta): string {
  const url = SITE + (path.length > 1 ? path.replace(/\/+$/, '') : '/');
  const image = SITE + (m.image ?? '/og.png');
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    `<meta name="robots" content="${m.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:site_name" content="Boss Grid" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    ...(m.crumbs ? [`<script type="application/ld+json">${crumbData(m.crumbs)}</script>`] : []),
  ].join('\n    ');
}

const crumbData = (crumbs: [string, string][]) => JSON.stringify({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: crumbs.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })),
}).replace(/</g, '\\u003c');

// No dates: the database does not say when a listing last changed, and search engines stop trusting made-up ones.
export function sitemapXml(paths: string[]): string {
  const urls = paths.map((p) => `  <url><loc>${esc(SITE + p)}</loc><priority>${p === '/' ? '1.0' : p.split('/').length > 2 ? '0.7' : '0.9'}</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export const PUBLIC_PATHS = Object.keys(PAGES).filter((p) => !PAGES[p].noindex);
