import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const signOut = vi.fn();
vi.mock('../../lib/supabase', () => ({ RECOVERING: 'bg-recovering', signOut: () => signOut() }));
const { default: RecoveryGuard } = await import('./RecoveryGuard');

describe('reset link sign-in', () => {
  it('stays on the reset page, and is signed out anywhere else', () => {
    localStorage.setItem('bg-recovering', '1');
    render(<MemoryRouter initialEntries={['/reset-password']}><RecoveryGuard /></MemoryRouter>);
    expect(signOut).not.toHaveBeenCalled();
    render(<MemoryRouter initialEntries={['/accounts']}><RecoveryGuard /></MemoryRouter>);
    expect(signOut).toHaveBeenCalledOnce();
    expect(localStorage.getItem('bg-recovering')).toBeNull();
  });
});
