import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ask, askText } from '../../lib/ask';
import DialogHost from './DialogHost';

describe('in-site confirmations', () => {
  it('answer yes, no and Escape, and wait for a required reason', async () => {
    render(<DialogHost />);
    let answer = ask({ title: 'Delete BG1?', message: 'This cannot be undone.', confirm: 'Delete listing', danger: true });
    expect(await screen.findByRole('alertdialog', { name: 'Delete BG1?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete listing' }));
    expect(await answer).toBe(true);
    expect(screen.queryByRole('alertdialog')).toBeNull();

    answer = ask({ title: 'Close this chat?' });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await answer).toBe(false);

    answer = ask({ title: 'Mark as sold?' });
    await screen.findByRole('alertdialog');
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(await answer).toBe(false);

    const reason = askText({ title: 'Reject?', input: { label: 'Reason', required: true }, confirm: 'Reject' });
    const send = await screen.findByRole('button', { name: 'Reject' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Blurry photos ' } });
    fireEvent.click(send);
    expect(await reason).toBe('Blurry photos');
  });
});
