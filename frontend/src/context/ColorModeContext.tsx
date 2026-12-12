import { createContext, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

export type ColorMode = 'light' | 'dark';
export type ColorModePreference = ColorMode | 'system';

export interface ColorModeContextType {
  /** The mode on screen now. */
  colorMode: ColorMode;
  /** What the user chose. `system` follows the device. */
  preference: ColorModePreference;
  setPreference: (preference: ColorModePreference) => void;
  toggleColorMode: () => void;
}

export const ColorModeContext = createContext<ColorModeContextType | undefined>(undefined);

const STORAGE_KEY = 'color_mode';
const DARK_QUERY = '(prefers-color-scheme: dark)';

const readPreference = (): ColorModePreference => {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked by browser settings; follow the device instead.
  }
  return stored === 'light' || stored === 'dark' ? stored : 'system';
};

const applyColorMode = (mode: ColorMode): void => {
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
  root.style.colorScheme = mode;
};

/** Sets the class on <html> that Chakra's `_dark` and `_light` conditions read. */
export function ColorModeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ColorModePreference>(readPreference);
  const [systemMode, setSystemMode] = useState<ColorMode>(() =>
    window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light',
  );
  const colorMode = preference === 'system' ? systemMode : preference;

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemMode(query.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // Before paint, so a dark page never flashes white.
  useLayoutEffect(() => applyColorMode(colorMode), [colorMode]);

  const setPreference = useCallback((next: ColorModePreference) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Blocked storage: the choice still applies until the page is reloaded.
    }
    setPreferenceState(next);
  }, []);

  const value = useMemo(
    () => ({
      colorMode,
      preference,
      setPreference,
      toggleColorMode: () => setPreference(colorMode === 'dark' ? 'light' : 'dark'),
    }),
    [colorMode, preference, setPreference],
  );

  return <ColorModeContext.Provider value={value}>{children}</ColorModeContext.Provider>;
}
