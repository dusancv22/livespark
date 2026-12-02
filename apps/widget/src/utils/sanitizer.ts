/**
 * Lightweight HTML sanitizer to replace DOMPurify
 * Only allows safe HTML tags and attributes
 */

interface SanitizerOptions {
  allowedTags?: string[];
  allowedAttributes?: string[];
}

/**
 * Simple HTML escape function for basic text sanitization
 */
export function escapeHtml(text: string): string {
  const htmlEscapes: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  
  return text.replace(/[&<>"']/g, (match) => htmlEscapes[match] || match);
}

/**
 * Simple HTML sanitizer that allows only basic formatting tags
 * This is a minimal implementation focused on bundle size
 */
export function sanitizeHtml(
  input: string, 
  _options: SanitizerOptions = {}
): string {
  // For now, return escaped HTML for maximum safety and minimal bundle size
  // In a production environment, you might want a more sophisticated parser
  // but for the widget's needs, this provides good security with minimal overhead
  return escapeHtml(input);
}

/**
 * Safe text rendering for messages
 * Handles line breaks and basic text formatting
 */
export function renderSafeText(text: string): string {
  // Convert line breaks to <br> tags and escape HTML
  return escapeHtml(text).replace(/\n/g, '<br>');
}