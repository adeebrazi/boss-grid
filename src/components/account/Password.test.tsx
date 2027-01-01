import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The password goes only to Supabase Auth (stored there as a bcrypt hash); the site keeps no copy.
const updateUser = vi.fn<(change: unknown) => Promise<{ data: object; error: null | { message: string } }>>(async () => ({ data: {}, error: null }));
const signedIn = vi.fn(async () => true);
const toast = { error: vi.fn(), success: vi.fn() };
vi.mock('sonner', () => ({ toast }));
vi.mock('../../lib/supabase', async (real) => {
  const chain: Record<string, unknown> = {};
  const done = Promise.resolve({ data: null, error: null });
  for (const k of ['select', 'eq', 'order', 'limit', 'maybeSingle', 'single']) chain[k] = () => chain;
  chain.then = done.then.bind(done);
  return {
    ...(await real<typeof import('../../lib/supabase')>()),
    stillSignedIn: signedIn,
    supabase: { auth: { updateUser }, rpc: () => done, from: () => chain, storage: { from: () => chain } },
  };
});

async function fill(password: string, again: string) {
  const { default: Settings } = await import('./Settings');
  render(<MemoryRouter><Settings user={{ id: 'u1', email: 'a@example.com', name: 'A' }} role="buyer" /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Repeat new password'), { target: { value: again } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
}

describe('changing the password', () => {
  beforeEach(() => { cleanup(); vi.clearAllMocks(); });

  it('sends the new password to Supabase Auth and clears the form', async () => {
    await fill('new-secret-123', 'new-secret-123');
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: 'new-secret-123' }));
    await waitFor(() => expect((screen.getByLabelText('New password') as HTMLInputElement).value).toBe(''));
    expect(toast.success).toHaveBeenCalledWith('Password changed.');
  });

  it('refuses two different passwords without sending anything', async () => {
    await fill('new-secret-123', 'other-secret-1');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('The two passwords are not the same.'));
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('sends nothing when the sign-in has ended', async () => {
    signedIn.mockResolvedValueOnce(false);
    await fill('new-secret-123', 'new-secret-123');
    await waitFor(() => expect(signedIn).toHaveBeenCalled());
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('shows the Supabase error and keeps the form when the change is refused', async () => {
    updateUser.mockResolvedValueOnce({ data: {}, error: { message: 'New password should be different from the old password.' } });
    await fill('same-secret-12', 'same-secret-12');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('New password should be different from the old password.'));
    expect((screen.getByLabelText('New password') as HTMLInputElement).value).toBe('same-secret-12');
  });
});
