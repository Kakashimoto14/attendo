export const SETTINGS_KEY = 'attendo.settings.v1';

export const DEFAULT_SETTINGS = {
  theme: 'Light mode',
  fontSize: 'Medium'
};

export function readSettings() {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    const parsed = saved ? JSON.parse(saved) : {};
    const savedSettings = parsed && typeof parsed === 'object' ? { ...parsed } : {};
    delete savedSettings.accent;
    delete savedSettings.emailNotifications;
    const settings = { ...DEFAULT_SETTINGS, ...savedSettings };
    if (!['Light mode', 'Dark mode', 'System default'].includes(settings.theme)) settings.theme = 'Light mode';
    if (!['Small', 'Medium', 'Large'].includes(settings.fontSize)) settings.fontSize = 'Medium';
    return { settings, error: '' };
  } catch (error) {
    console.error('Unable to load settings.', error);
    return { settings: DEFAULT_SETTINGS, error: 'Settings could not be loaded. Check browser storage and reload.' };
  }
}

export function applySettings(settings) {
  const root = document.documentElement;
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => {
    const isDark = settings.theme === 'Dark mode'
      || (settings.theme === 'System default' && systemTheme.matches);
    root.dataset.theme = isDark ? 'dark' : 'light';
  };

  root.dataset.fontSize = settings.fontSize.toLowerCase();
  applyTheme();
  systemTheme.addEventListener('change', applyTheme);
  return () => systemTheme.removeEventListener('change', applyTheme);
}
