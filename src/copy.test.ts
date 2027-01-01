// @vitest-environment node
// Payments are live (043): no page may still say the site takes no payments.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));

describe('payment wording', () => {
  it('never says the site takes no payments', () => {
    const stale = /nothing is (bought|paid)|no payments here|takes no payments|no checkout, payment or escrow|no escrow or payment|integration pending|no buying, checkout/i;
    expect(files('src').filter((f) => stale.test(readFileSync(f, 'utf8')))).toEqual([]);
  });

  it('never tells visitors that a policy page is still a draft', () => {
    expect(files('src').filter((f) => /draft text/i.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});
