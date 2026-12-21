import { lsKey } from './settings';

/** Where the Clear glass setup stopped (SetupGlass.tsx), kept in this browser: the app opens it again on that step. */

const markKey = (me: string) => lsKey(`setup:${me}`);
export const setupMark = {
  get(me: string): { ws: string; step: number } | null {
    try {
      const v = JSON.parse(localStorage.getItem(markKey(me)) ?? 'null');
      return v && typeof v.ws === 'string' && typeof v.step === 'number' ? v : null;
    } catch {
      return null;
    }
  },
  set(me: string, ws: string, step: number) {
    try {
      localStorage.setItem(markKey(me), JSON.stringify({ ws, step }));
    } catch {
      /* private window: the setup ends where it is closed */
    }
  },
  clear(me: string) {
    try {
      localStorage.removeItem(markKey(me));
    } catch {
      /* nothing kept */
    }
  },
};
