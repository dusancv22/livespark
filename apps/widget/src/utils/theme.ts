export interface ThemeColors {
  primary: string;
  primaryHover: string;
  background: string;
  surface: string;
  text: string;
  textSecondary: string;
  border: string;
  shadow: string;
  success: string;
  warning: string;
  error: string;
}

export const lightTheme: ThemeColors = {
  primary: 'var(--livespark-primary-color, #3B82F6)',
  primaryHover: 'var(--livespark-primary-hover, #2563EB)',
  background: 'var(--livespark-background, #FFFFFF)',
  surface: 'var(--livespark-surface, #F9FAFB)',
  text: 'var(--livespark-text, #111827)',
  textSecondary: 'var(--livespark-text-secondary, #6B7280)',
  border: 'var(--livespark-border, #E5E7EB)',
  shadow: 'var(--livespark-shadow, 0 10px 15px -3px rgba(0, 0, 0, 0.1))',
  success: 'var(--livespark-success, #10B981)',
  warning: 'var(--livespark-warning, #F59E0B)',
  error: 'var(--livespark-error, #EF4444)',
};

export const darkTheme: ThemeColors = {
  primary: 'var(--livespark-primary-color, #3B82F6)',
  primaryHover: 'var(--livespark-primary-hover, #2563EB)',
  background: 'var(--livespark-background, #1F2937)',
  surface: 'var(--livespark-surface, #374151)',
  text: 'var(--livespark-text, #F9FAFB)',
  textSecondary: 'var(--livespark-text-secondary, #D1D5DB)',
  border: 'var(--livespark-border, #4B5563)',
  shadow: 'var(--livespark-shadow, 0 10px 15px -3px rgba(0, 0, 0, 0.3))',
  success: 'var(--livespark-success, #10B981)',
  warning: 'var(--livespark-warning, #F59E0B)',
  error: 'var(--livespark-error, #EF4444)',
};

export function getTheme(themeName: 'light' | 'dark' | 'auto'): ThemeColors {
  if (themeName === 'auto') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? darkTheme : lightTheme;
  }
  
  return themeName === 'dark' ? darkTheme : lightTheme;
}

export function applyThemeVariables(theme: ThemeColors): void {
  const root = document.documentElement;
  
  Object.entries(theme).forEach(([key, value]) => {
    root.style.setProperty(`--livespark-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`, value);
  });
}

export function createThemeStyles(): string {
  return `
    .livespark-widget * {
      box-sizing: border-box;
    }
    
    .livespark-widget {
      --primary: ${lightTheme.primary};
      --primary-hover: ${lightTheme.primaryHover};
      --background: ${lightTheme.background};
      --surface: ${lightTheme.surface};
      --text: ${lightTheme.text};
      --text-secondary: ${lightTheme.textSecondary};
      --border: ${lightTheme.border};
      --shadow: ${lightTheme.shadow};
      --success: ${lightTheme.success};
      --warning: ${lightTheme.warning};
      --error: ${lightTheme.error};
    }
    
    .livespark-theme-dark .livespark-widget {
      --primary: ${darkTheme.primary};
      --primary-hover: ${darkTheme.primaryHover};
      --background: ${darkTheme.background};
      --surface: ${darkTheme.surface};
      --text: ${darkTheme.text};
      --text-secondary: ${darkTheme.textSecondary};
      --border: ${darkTheme.border};
      --shadow: ${darkTheme.shadow};
      --success: ${darkTheme.success};
      --warning: ${darkTheme.warning};
      --error: ${darkTheme.error};
    }
    
    @media (prefers-color-scheme: dark) {
      .livespark-theme-auto .livespark-widget {
        --primary: ${darkTheme.primary};
        --primary-hover: ${darkTheme.primaryHover};
        --background: ${darkTheme.background};
        --surface: ${darkTheme.surface};
        --text: ${darkTheme.text};
        --text-secondary: ${darkTheme.textSecondary};
        --border: ${darkTheme.border};
        --shadow: ${darkTheme.shadow};
        --success: ${darkTheme.success};
        --warning: ${darkTheme.warning};
        --error: ${darkTheme.error};
      }
    }
  `;
}

// Utility function to detect system theme changes
export function watchSystemTheme(callback: (isDark: boolean) => void): () => void {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = (e: MediaQueryListEvent) => callback(e.matches);
  
  mediaQuery.addEventListener('change', handler);
  
  // Call once with initial value
  callback(mediaQuery.matches);
  
  // Return cleanup function
  return () => mediaQuery.removeEventListener('change', handler);
}