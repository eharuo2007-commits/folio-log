import { useCallback, useEffect, useState } from 'react';

export type ColorMode = 'system' | 'light' | 'dark';
export type ResolvedColorMode = 'light' | 'dark';

export const DARK_THEMES = ['editorial', 'sepia-night', 'forest', 'plum'] as const;
export type DarkThemeId = (typeof DARK_THEMES)[number];

export const LIGHT_THEMES = ['paper', 'parchment', 'sage', 'lavender'] as const;
export type LightThemeId = (typeof LIGHT_THEMES)[number];

export interface ThemeDefinition<T extends string = string> {
  id: T;
  name: string;
  subtitle: string;
  mode: ResolvedColorMode;
  themeColor: string;
  swatches: readonly [string, string, string];
}

export const DARK_THEME_LIST: readonly ThemeDefinition<DarkThemeId>[] = [
  {
    id: 'editorial',
    name: 'Editorial Noturno',
    subtitle: 'Grafite clássico com azul suave',
    mode: 'dark',
    themeColor: '#0d1117',
    swatches: ['#0d1117', '#1c2430', '#6ea8fe'],
  },
  {
    id: 'sepia-night',
    name: 'Sépia Noturno',
    subtitle: 'Café quente para leitura à noite',
    mode: 'dark',
    themeColor: '#16120f',
    swatches: ['#16120f', '#28211b', '#e0a458'],
  },
  {
    id: 'forest',
    name: 'Bosque Profundo',
    subtitle: 'Verde musgo com esmeralda suave',
    mode: 'dark',
    themeColor: '#0d1512',
    swatches: ['#0d1512', '#192722', '#56c596'],
  },
  {
    id: 'plum',
    name: 'Ametista',
    subtitle: 'Ameixa escuro com lavanda',
    mode: 'dark',
    themeColor: '#14101a',
    swatches: ['#14101a', '#241d30', '#b794f6'],
  },
];

export const LIGHT_THEME_LIST: readonly ThemeDefinition<LightThemeId>[] = [
  {
    id: 'paper',
    name: 'Papel Editorial',
    subtitle: 'Branco limpo com azul tinta',
    mode: 'light',
    themeColor: '#f8f9fb',
    swatches: ['#f8f9fb', '#ffffff', '#2563eb'],
  },
  {
    id: 'parchment',
    name: 'Pergaminho',
    subtitle: 'Creme quente estilo papel de livro',
    mode: 'light',
    themeColor: '#f6f1e7',
    swatches: ['#f6f1e7', '#fffcf6', '#b45309'],
  },
  {
    id: 'sage',
    name: 'Folha de Sálvia',
    subtitle: 'Verde suave descansado para os olhos',
    mode: 'light',
    themeColor: '#f2f7f4',
    swatches: ['#f2f7f4', '#ffffff', '#15803d'],
  },
  {
    id: 'lavender',
    name: 'Névoa Lavanda',
    subtitle: 'Lilás leve com roxo editorial',
    mode: 'light',
    themeColor: '#f6f4fb',
    swatches: ['#f6f4fb', '#ffffff', '#6d28d9'],
  },
];

export const STORAGE_KEY_COLOR_SCHEME = 'color-scheme';
export const STORAGE_KEY_DARK_THEME = 'folio-log-dark-theme';
export const STORAGE_KEY_LIGHT_THEME = 'folio-log-light-theme';

export const DEFAULT_DARK_THEME: DarkThemeId = 'editorial';
export const DEFAULT_LIGHT_THEME: LightThemeId = 'paper';

export interface ThemePreferences {
  mode: ColorMode;
  darkTheme: DarkThemeId;
  lightTheme: LightThemeId;
}

export function isDarkThemeId(value: unknown): value is DarkThemeId {
  return typeof value === 'string' && (DARK_THEMES as readonly string[]).includes(value);
}

export function isLightThemeId(value: unknown): value is LightThemeId {
  return typeof value === 'string' && (LIGHT_THEMES as readonly string[]).includes(value);
}

export function getSystemColorMode(): ResolvedColorMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function readStoredThemePreferences(): ThemePreferences {
  if (typeof window === 'undefined') {
    return {
      mode: 'system',
      darkTheme: DEFAULT_DARK_THEME,
      lightTheme: DEFAULT_LIGHT_THEME,
    };
  }

  let mode: ColorMode = 'system';
  let darkTheme: DarkThemeId = DEFAULT_DARK_THEME;
  let lightTheme: LightThemeId = DEFAULT_LIGHT_THEME;

  try {
    const storedScheme = window.localStorage.getItem(STORAGE_KEY_COLOR_SCHEME);
    if (storedScheme === 'light' || storedScheme === 'dark') {
      mode = storedScheme;
    }

    const storedDark = window.localStorage.getItem(STORAGE_KEY_DARK_THEME);
    if (isDarkThemeId(storedDark)) {
      darkTheme = storedDark;
    }

    const storedLight = window.localStorage.getItem(STORAGE_KEY_LIGHT_THEME);
    if (isLightThemeId(storedLight)) {
      lightTheme = storedLight;
    }
  } catch {
    // localStorage indisponível — usa valores padrão
  }

  return { mode, darkTheme, lightTheme };
}

export function resolveColorMode(
  mode: ColorMode,
  systemMode: ResolvedColorMode,
): ResolvedColorMode {
  return mode === 'system' ? systemMode : mode;
}

export function getThemeColorHex(
  resolvedMode: ResolvedColorMode,
  darkTheme: DarkThemeId,
  lightTheme: LightThemeId,
): string {
  if (resolvedMode === 'dark') {
    return (
      DARK_THEME_LIST.find((t) => t.id === darkTheme)?.themeColor ?? DARK_THEME_LIST[0].themeColor
    );
  }
  return (
    LIGHT_THEME_LIST.find((t) => t.id === lightTheme)?.themeColor ?? LIGHT_THEME_LIST[0].themeColor
  );
}

export function applyThemeToDocument(
  prefs: ThemePreferences,
  systemMode: ResolvedColorMode = getSystemColorMode(),
): void {
  if (typeof document === 'undefined') {
    return;
  }

  const metaScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (metaScheme) {
    metaScheme.content = prefs.mode === 'system' ? 'light dark' : prefs.mode;
  }

  const root = document.documentElement;
  root.dataset.darkTheme = prefs.darkTheme;
  root.dataset.lightTheme = prefs.lightTheme;

  const resolved = resolveColorMode(prefs.mode, systemMode);
  const metaThemeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.content = getThemeColorHex(resolved, prefs.darkTheme, prefs.lightTheme);
  }
}

function persistThemePreferences(prefs: ThemePreferences): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (prefs.mode === 'system') {
      window.localStorage.removeItem(STORAGE_KEY_COLOR_SCHEME);
    } else {
      window.localStorage.setItem(STORAGE_KEY_COLOR_SCHEME, prefs.mode);
    }
    window.localStorage.setItem(STORAGE_KEY_DARK_THEME, prefs.darkTheme);
    window.localStorage.setItem(STORAGE_KEY_LIGHT_THEME, prefs.lightTheme);
  } catch {
    // Falha silenciosa se armazenamento local estiver bloqueado
  }
}

export function useTheme() {
  const [prefs, setPrefs] = useState<ThemePreferences>(() => readStoredThemePreferences());
  const [systemMode, setSystemMode] = useState<ResolvedColorMode>(() => getSystemColorMode());

  const resolvedMode = resolveColorMode(prefs.mode, systemMode);

  useEffect(() => {
    applyThemeToDocument(prefs, systemMode);
  }, [prefs, systemMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemMode(event.matches ? 'dark' : 'light');
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === STORAGE_KEY_COLOR_SCHEME ||
        event.key === STORAGE_KEY_DARK_THEME ||
        event.key === STORAGE_KEY_LIGHT_THEME ||
        event.key === null
      ) {
        setPrefs(readStoredThemePreferences());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setMode = useCallback((mode: ColorMode) => {
    setPrefs((prev) => {
      const next = { ...prev, mode };
      persistThemePreferences(next);
      return next;
    });
  }, []);

  const setDarkTheme = useCallback((darkTheme: DarkThemeId) => {
    setPrefs((prev) => {
      const next = { ...prev, darkTheme };
      persistThemePreferences(next);
      return next;
    });
  }, []);

  const setLightTheme = useCallback((lightTheme: LightThemeId) => {
    setPrefs((prev) => {
      const next = { ...prev, lightTheme };
      persistThemePreferences(next);
      return next;
    });
  }, []);

  return {
    mode: prefs.mode,
    systemMode,
    resolvedMode,
    darkTheme: prefs.darkTheme,
    lightTheme: prefs.lightTheme,
    setMode,
    setDarkTheme,
    setLightTheme,
  };
}
