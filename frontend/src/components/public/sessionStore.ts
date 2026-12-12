/**
 * sessionStorage that never throws. It can be missing or blocked, for example in some
 * private browsing modes or embedded browsers. Then values are kept in memory instead,
 * which lasts until the page is reloaded.
 */
const memory = new Map<string, string>();

export const sessionStore = {
  get: (key: string): string | null => {
    try {
      const value = window.sessionStorage.getItem(key);
      if (value !== null) return value;
    } catch {
      // Not available: only the copy in memory is left.
    }
    return memory.get(key) ?? null;
  },

  set: (key: string, value: string): void => {
    try {
      window.sessionStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },

  remove: (key: string): void => {
    memory.delete(key);
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Not available.
    }
  },
};
