import { useSyncExternalStore } from 'react';

// The cart and the wishlist are shortlists kept on this device: only ids are stored, so details and availability are always read fresh.
// Ids look like "account:<token>" or "clan:<id>".
type List = 'cart' | 'wishlist';
const listeners = new Set<() => void>();

function read(key: List): string {
  try {
    return localStorage.getItem(key) ?? '[]';
  } catch {
    return '[]';
  }
}

export function parseCart(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function toggle(key: List, id: string) {
  const items = parseCart(read(key));
  try {
    localStorage.setItem(key, JSON.stringify(items.includes(id) ? items.filter((i) => i !== id) : [...items, id]));
  } catch {
    return; // storage blocked: the list stays empty
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener('storage', notify); // other tabs
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', notify);
  };
}

const readers = { cart: () => read('cart'), wishlist: () => read('wishlist') }; // stable, as useSyncExternalStore needs
const useList = (key: List) => parseCart(useSyncExternalStore(subscribe, readers[key], () => '[]')); // empty in pages written at build time

export const toggleCart = (id: string) => toggle('cart', id);
export const dropFromCart = (id: string) => { if (parseCart(read('cart')).includes(id)) toggle('cart', id); }; // safe to repeat: toggleCart would put it back
export const useCart = () => useList('cart');
export const toggleWish = (id: string) => toggle('wishlist', id);
export const useWishlist = () => useList('wishlist');
