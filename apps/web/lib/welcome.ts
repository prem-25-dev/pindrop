'use client';
import { create } from 'zustand';

/*
 * The first-visit welcome (sign in, or play as a guest). Remembered on this device, so it shows once.
 * The tour waits until the welcome is out of the way.
 */

const KEY = 'pinpoint-welcome';

interface WelcomeState {
  /** null until read from storage */
  seen: boolean | null;
  load: () => void;
  dismiss: () => void;
}

export const useWelcome = create<WelcomeState>((set) => ({
  seen: null,
  load: () => {
    let seen = false;
    try {
      seen = localStorage.getItem(KEY) === '1';
    } catch {
      seen = true; // storage blocked: never nag on every page
    }
    set({ seen });
  },
  dismiss: () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* storage blocked */
    }
    set({ seen: true });
  },
}));
