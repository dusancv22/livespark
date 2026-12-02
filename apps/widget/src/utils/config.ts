export interface WidgetConfig {
  websiteId: string;
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  theme: 'light' | 'dark' | 'auto';
  primaryColor: string;
  guestName?: string;
  guestEmail?: string;
  customStyles?: Record<string, string>;
  showBranding: boolean;
  enableFileUpload: boolean;
  enableEmoji: boolean;
  placeholder?: string;
  welcomeMessage?: string;
  offlineMessage?: string;
}

const DEFAULT_CONFIG: WidgetConfig = {
  websiteId: '',
  position: 'bottom-right',
  theme: 'light',
  primaryColor: '#3B82F6',
  showBranding: true,
  enableFileUpload: false,
  enableEmoji: true,
  placeholder: 'Type your message...',
  welcomeMessage: 'Hello! How can we help you today?',
  offlineMessage: 'We\'re currently offline. Please leave a message and we\'ll get back to you.',
};

export function getWidgetConfig(): WidgetConfig {
  try {
    // Try to get config from script tag attributes
    const scriptTag = document.querySelector('script[data-website-id]') as HTMLScriptElement;
    
    if (!scriptTag) {
      // Silent warning for production bundle size
      return DEFAULT_CONFIG;
    }
    
    const config: WidgetConfig = {
      ...DEFAULT_CONFIG,
      websiteId: scriptTag.dataset.websiteId || '',
      position: (scriptTag.dataset.position as WidgetConfig['position']) || DEFAULT_CONFIG.position,
      theme: (scriptTag.dataset.theme as WidgetConfig['theme']) || DEFAULT_CONFIG.theme,
      primaryColor: scriptTag.dataset.primaryColor || DEFAULT_CONFIG.primaryColor,
      guestName: scriptTag.dataset.guestName,
      guestEmail: scriptTag.dataset.guestEmail,
      showBranding: scriptTag.dataset.showBranding !== 'false',
      enableFileUpload: scriptTag.dataset.enableFileUpload === 'true',
      enableEmoji: scriptTag.dataset.enableEmoji !== 'false',
      placeholder: scriptTag.dataset.placeholder || DEFAULT_CONFIG.placeholder,
      welcomeMessage: scriptTag.dataset.welcomeMessage || DEFAULT_CONFIG.welcomeMessage,
      offlineMessage: scriptTag.dataset.offlineMessage || DEFAULT_CONFIG.offlineMessage,
    };
    
    // Parse custom styles if provided
    if (scriptTag.dataset.customStyles) {
      try {
        config.customStyles = JSON.parse(scriptTag.dataset.customStyles);
      } catch (e) {
        // Silent warning for production bundle size
      }
    }
    
    return config;
  } catch (error) {
    // Silent error for production bundle size
    return DEFAULT_CONFIG;
  }
}

export function validateConfig(config: WidgetConfig): boolean {
  if (!config.websiteId) {
    console.warn('⚠️ websiteId validation failed - no websiteId provided');
    return false;
  }
  
  // Allow test websiteIds for development
  if (config.websiteId.startsWith('test-') || 
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(config.websiteId)) {
    return true;
  }
  
  console.warn('⚠️ UUID validation failed - invalid websiteId format:', config.websiteId);
  return false;
}

export function applyThemeStyles(config: WidgetConfig): void {
  const root = document.documentElement;
  
  // Apply CSS custom properties for theming
  root.style.setProperty('--livespark-primary-color', config.primaryColor);
  
  // Apply custom styles if provided
  if (config.customStyles) {
    Object.entries(config.customStyles).forEach(([property, value]) => {
      if (property.startsWith('--')) {
        root.style.setProperty(property, value);
      }
    });
  }
  
  // Apply position class to body for positioning calculations
  document.body.classList.add(`livespark-position-${config.position}`);
  
  // Apply theme class
  document.body.classList.add(`livespark-theme-${config.theme}`);
}