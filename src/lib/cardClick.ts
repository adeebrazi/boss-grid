import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router';

// A click anywhere on a card opens its page, except on the card's own buttons and links, or while selecting text.
// Ctrl or Cmd click opens it in a new tab. Keyboard users keep the View link.
export function useCardOpen(path: string) {
  const navigate = useNavigate();
  return (event: MouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest('a, button, input, select, textarea, label, summary, [role="button"]')) return;
    if (window.getSelection()?.toString()) return;
    if (event.ctrlKey || event.metaKey) window.open(path, '_blank', 'noopener');
    else navigate(path);
  };
}
