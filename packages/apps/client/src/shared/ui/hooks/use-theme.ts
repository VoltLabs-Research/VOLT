import { useMedia } from '@/shared/ui/hooks/use-media';
import { readStoredString, removeStoredValue, writeStoredString } from '@/shared/utils/local-storage';
import { useEffect, useSyncExternalStore } from 'react';

export enum Theme {
    Light = 'light',
    Dark = 'dark',
    System = 'system'
};

export type VisualTheme = Theme.Light | Theme.Dark;

interface UseThemeReturn {
    
    theme: Theme;
    
    preference: Theme;
    setTheme: (theme: Theme) => void;
};

const THEME_STORAGE_KEY = 'theme';
const THEME_MEDIA_QUERY = '(prefers-color-scheme: dark)';

const getSystemTheme = (): Theme => {
    return window.matchMedia(THEME_MEDIA_QUERY).matches ? Theme.Dark : Theme.Light;
};

const getSavedTheme = (): Theme | null => {
    const savedTheme = readStoredString(THEME_STORAGE_KEY);

    if (savedTheme === Theme.Light || savedTheme === Theme.Dark || savedTheme === Theme.System) {
        return savedTheme;
    }

    if (savedTheme !== null) {
        removeStoredValue(THEME_STORAGE_KEY);
    }

    return null;
};

export const resolveEffectiveTheme = (preference: Theme): Theme => {
    if (preference === Theme.System) {
        return getSystemTheme();
    }

    return preference;
};

const applyTheme = (theme: Theme): void => {
    document.documentElement.setAttribute('data-theme', theme);
};

// One preference for the whole app: the header's toggle, the canvas toolbar, the settings page and
// the AI's set_theme tool all read and write it here, so a change in one shows in the others.
let preference: Theme = getSavedTheme() ?? Theme.System;
const preferenceListeners = new Set<() => void>();

const subscribeToPreference = (listener: () => void): (() => void) => {
    preferenceListeners.add(listener);
    return () => {
        preferenceListeners.delete(listener);
    };
};

const getPreference = (): Theme => preference;

export const setThemePreference = (theme: Theme): void => {
    preference = theme;
    writeStoredString(THEME_STORAGE_KEY, theme);
    preferenceListeners.forEach((listener) => listener());
};

const syncThemeColorMeta = (): void => {
    const backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();

    if (!backgroundColor) {
        return;
    }

    let themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (!themeColorMeta) {
        themeColorMeta = document.createElement('meta');
        themeColorMeta.setAttribute('name', 'theme-color');
        document.head.appendChild(themeColorMeta);
    }

    themeColorMeta.setAttribute('content', backgroundColor);
};

const useEffectiveTheme = (): { preference: Theme; theme: Theme } => {
    const current = useSyncExternalStore(subscribeToPreference, getPreference);
    const systemPrefersDark = useMedia(THEME_MEDIA_QUERY);
    const theme = current === Theme.System
        ? (systemPrefersDark ? Theme.Dark : Theme.Light)
        : current;
    return { preference: current, theme };
};

// The only writer of the document's theme, mounted once around the whole app.
export const useThemeInitialization = (): void => {
    const { theme } = useEffectiveTheme();

    useEffect(() => {
        applyTheme(theme);
        syncThemeColorMeta();
    }, [theme]);
};

export const useTheme = (): UseThemeReturn => {
    const { preference: current, theme } = useEffectiveTheme();

    return {
        theme,
        preference: current,
        setTheme: setThemePreference
    };
};
