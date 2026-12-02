import { render } from 'preact';
import { App } from './App';
import { createWidgetContainer, addGlobalStyles } from './utils/dom-utils';
import { createThemeStyles } from './utils/theme';
import './index.css';

// Error boundary for widget
const WidgetErrorBoundary = ({ children }: { children: any }) => {
  try {
    return children;
  } catch (error) {
    console.error('💥 LiveSpark Widget Error:', error);
    return (
      <div className="livespark-error" style={{ 
        position: 'fixed', 
        bottom: '20px', 
        right: '20px', 
        background: '#ef4444', 
        color: 'white', 
        padding: '8px 12px', 
        borderRadius: '6px',
        fontSize: '12px',
        zIndex: 2147483647
      }}>
        Widget Error: {error instanceof Error ? error.message : 'Unknown error'}
      </div>
    );
  }
};

// Widget initialization function
function initializeWidget(): void {
  try {
    console.log('🚀 Initializing LiveSpark Widget...');
    
    // Add global theme styles
    console.log('🎨 Adding global theme styles...');
    addGlobalStyles(createThemeStyles());
    
    // Find or create widget container
    let widgetContainer = document.getElementById('livespark-widget-container');
    
    if (!widgetContainer) {
      console.log('📍 Creating widget container...');
      widgetContainer = createWidgetContainer();
      document.body.appendChild(widgetContainer);
    } else {
      console.log('📍 Using existing widget container');
    }

    // Add temporary loading indicator that will be replaced
    if (!widgetContainer.hasChildNodes()) {
      widgetContainer.innerHTML = '<div class="livespark-loading">💬</div>';
    }

    console.log('⚙️ Rendering Preact app...');
    // Render widget with error boundary
    render(
      <WidgetErrorBoundary>
        <App containerId="livespark-widget-container" />
      </WidgetErrorBoundary>,
      widgetContainer
    );

    console.log('✅ Widget initialized successfully!');
  } catch (error) {
    console.error('💥 LiveSpark: Failed to initialize widget:', error);
    // Show error to user
    const errorDiv = document.createElement('div');
    errorDiv.className = 'livespark-init-error';
    errorDiv.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #ef4444;
      color: white;
      padding: 8px 12px;
      border-radius: 6px;
      font-size: 12px;
      z-index: 2147483647;
      font-family: system-ui, sans-serif;
    `;
    errorDiv.textContent = 'LiveSpark: Failed to load chat widget';
    document.body.appendChild(errorDiv);
  }
}

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeWidget);
} else {
  initializeWidget();
}

// Global API for manual initialization
(window as any).LiveSpark = {
  init: initializeWidget,
  version: '1.0.0',
};

// Removed legacy module.exports for bundle size optimization