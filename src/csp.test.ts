import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The site's Content-Security-Policy (public/_headers) allows index.html's inline scripts by hash.
describe('content security policy', () => {
  it('allows every inline script in index.html, and nothing else inline', () => {
    const html = readFileSync('index.html', 'utf8');
    const csp = readFileSync('public/_headers', 'utf8').match(/Content-Security-Policy: (.*)/)![1];
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    expect(inline.length).toBeGreaterThan(0);
    for (const hash of inline) expect(csp).toContain(hash);
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
  });
  it("lets Cashfree's script load and take the buyer to its own page, and nothing of Razorpay any more", () => {
    const csp = readFileSync('public/_headers', 'utf8').match(/Content-Security-Policy: (.*)/)![1];
    const directive = (name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `))!;
    expect(directive('script-src')).toContain('https://sdk.cashfree.com');
    expect(directive('frame-src')).toContain('https://*.cashfree.com'); // without its hidden frames the script never leaves for the payment page
    expect(directive('form-action')).toContain('https://*.cashfree.com'); // api. and payments.
    expect(csp).not.toContain('razorpay');
  });
});
