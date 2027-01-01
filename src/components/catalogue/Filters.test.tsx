import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ClanFilters } from './Filters';

describe('filters on a phone', () => {
  it('stay folded until the Filters button opens them, and Show results folds them again', () => {
    const { container } = render(<MemoryRouter initialEntries={['/clans?level=5']}><ClanFilters signedIn count={3} /></MemoryRouter>);
    const panel = container.querySelector('.filters')!;
    expect(panel.classList.contains('open')).toBe(false);
    const toggle = screen.getByRole('button', { name: /^Filters \(1\)/ }); // one filter is on
    fireEvent.click(toggle);
    expect(panel.classList.contains('open')).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Show 3 results' }));
    expect(panel.classList.contains('open')).toBe(false);
  });
});
