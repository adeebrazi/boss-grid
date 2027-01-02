// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import Price from './Price';

const checking = { loading: true, user: null, role: 'visitor' as const };
const show = () => render(<MemoryRouter><Price price={null} auth={checking} /></MemoryRouter>);
afterEach(() => { cleanup(); localStorage.clear(); window.history.replaceState(null, '', '/'); });

it('asks a visitor to sign in straight away, so the page does not jump once the sign-in check is done', () => {
  show();
  expect(screen.getByRole('link', { name: 'Sign in to see the price' })).toBeTruthy();
});

it('waits for the check when this device has a Firebase sign-in stored, and does not stall on unrelated ?code= params', () => {
  localStorage.setItem('firebase:authUser:test', '{}');
  show();
  expect(screen.getByText('…')).toBeTruthy();
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, '', '/?code=abc');
  show();
  expect(screen.getByRole('link', { name: 'Sign in to see the price' })).toBeTruthy();
});
