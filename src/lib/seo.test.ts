import { describe, expect, it } from 'vitest';
import { headTags, metaFor, PUBLIC_PATHS, sitemapXml } from './seo';

describe('seo', () => {
  it('keeps private pages out of search and public ones in', () => {
    expect(metaFor('/chat').noindex).toBe(true);
    // one chat, one Admin tab, one of a seller's own listings: named after their page, and never in search results
    for (const [path, title] of [['/chat/4839201', 'Chat'], ['/chat/team', 'Chat'], ['/admin/chats/4839201', 'Admin'], ['/sell/BG1/edit', 'Sell']]) {
      expect([metaFor(path).title.startsWith(title), metaFor(path).noindex], path).toEqual([true, true]);
    }
    expect(metaFor('/accounts/').noindex).toBeFalsy();
    expect(PUBLIC_PATHS).toContain('/accounts');
    expect(PUBLIC_PATHS).not.toContain('/settings');
  });
  it('names detail pages and escapes what goes into the page', () => {
    expect(metaFor('/accounts/BG12').title).toContain('BG12');
    const html = headTags('/x', { title: 'a"<b>', description: 'd' });
    expect(html).not.toContain('a"<b>');
    expect(html).toContain('<link rel="canonical" href="https://market.bossgrid.in/x" />');
  });
  it('writes a sitemap', () => {
    const xml = sitemapXml(['/', '/accounts/BG1&2']);
    expect(xml).toContain('<loc>https://market.bossgrid.in/</loc>');
    expect(xml).toContain('BG1&#38;2');
  });
});
