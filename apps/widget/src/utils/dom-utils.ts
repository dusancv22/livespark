/**
 * Safe DOM utilities for widget integration
 */

export function createWidgetContainer(): HTMLDivElement {
  const container = document.createElement('div');
  container.id = 'livespark-widget-container';
  container.setAttribute('data-livespark-widget', 'true');
  
  // Ensure widget doesn't interfere with host site
  container.style.cssText = `
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    position: fixed !important;
    z-index: 2147483647 !important;
    pointer-events: auto !important;
  `;
  
  return container;
}

export function getWidgetPosition(position: string): { bottom?: string; top?: string; left?: string; right?: string } {
  const offset = '20px';
  
  switch (position) {
    case 'bottom-left':
      return { bottom: offset, left: offset };
    case 'bottom-right':
      return { bottom: offset, right: offset };
    case 'top-left':
      return { top: offset, left: offset };
    case 'top-right':
      return { top: offset, right: offset };
    default:
      return { bottom: offset, right: offset };
  }
}

export function applyWidgetPosition(element: HTMLElement, position: string): void {
  const coords = getWidgetPosition(position);
  Object.assign(element.style, coords);
}

export function scrollToBottom(element: HTMLElement): void {
  try {
    element.scrollTop = element.scrollHeight;
  } catch (error) {
    // Fallback for cases where scrolling might fail
    setTimeout(() => {
      try {
        element.scrollTop = element.scrollHeight;
      } catch (e) {
        // Silent fail for production bundle size
      }
    }, 0);
  }
}

export function isElementInViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): ((...args: Parameters<T>) => void) & { cancel: () => void } {
  let timeout: number | null = null;
  
  const executedFunction = function(...args: Parameters<T>) {
    const later = () => {
      timeout = null;
      func(...args);
    };
    
    if (timeout) clearTimeout(timeout as any);
    timeout = setTimeout(later, wait) as any;
  };
  
  executedFunction.cancel = function() {
    if (timeout) {
      clearTimeout(timeout as any);
      timeout = null;
    }
  };
  
  return executedFunction as ((...args: Parameters<T>) => void) & { cancel: () => void };
}

export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean;
  
  return function executedFunction(...args: Parameters<T>) {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

export function sanitizeClassName(className: string): string {
  return className.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function addGlobalStyles(css: string): void {
  const styleId = 'livespark-widget-styles';
  let style = document.getElementById(styleId);
  
  if (!style) {
    style = document.createElement('style');
    style.id = styleId;
    (style as any).type = 'text/css';
    document.head.appendChild(style);
  }
  
  style.textContent = css;
}

export function removeGlobalStyles(): void {
  const style = document.getElementById('livespark-widget-styles');
  if (style) {
    style.remove();
  }
}

// Focus management for accessibility
export function trapFocus(element: HTMLElement): () => void {
  const focusableElements = element.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  
  const firstFocusable = focusableElements[0] as HTMLElement;
  const lastFocusable = focusableElements[focusableElements.length - 1] as HTMLElement;
  
  const handleTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    
    if (e.shiftKey) {
      if (document.activeElement === firstFocusable) {
        lastFocusable.focus();
        e.preventDefault();
      }
    } else {
      if (document.activeElement === lastFocusable) {
        firstFocusable.focus();
        e.preventDefault();
      }
    }
  };
  
  element.addEventListener('keydown', handleTabKey);
  
  // Focus first element
  if (firstFocusable) {
    firstFocusable.focus();
  }
  
  // Return cleanup function
  return () => {
    element.removeEventListener('keydown', handleTabKey);
  };
}