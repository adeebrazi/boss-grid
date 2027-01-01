import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const error = vi.fn();
const rpc = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (m: string) => error(m), success: vi.fn() } }));
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { avatar: null } }) }) }) }) },
  report: () => true,
}));

describe('profile picture', () => {
  it('refuses a picture over 10 MB before uploading anything', async () => {
    const { default: ProfilePicture } = await import('./ProfilePicture');
    render(<ProfilePicture userId="u" />);
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'me.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Upload picture/), { target: { files: [big] } });
    await waitFor(() => expect(error).toHaveBeenCalledWith('The picture must be 10 MB or smaller.'));
    expect(rpc).not.toHaveBeenCalled();
  });
});
