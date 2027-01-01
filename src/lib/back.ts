import { useLocation } from 'react-router';

// Where signing in lands: the home page, except for someone who came for a chat (an email leads straight to it). They go on to that chat.
// The pages /login and /register get it from the link that led there.
export function useBack(): string {
  const { pathname, search, state } = useLocation();
  if (/^\/chat\b/.test(pathname)) return pathname + search.replace(/[?&]code=[^&]*/, ''); // not with the code of a sign-in that was used already
  return (state as { back?: string } | null)?.back ?? '/';
}
