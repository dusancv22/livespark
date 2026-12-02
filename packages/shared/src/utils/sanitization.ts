// Message sanitization utilities
export const sanitizeMessage = (input: string): string => {
  // Basic HTML escaping
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .trim();
};

export const sanitizeDisplayName = (name: string): string => {
  return name
    .replace(/[<>]/g, '') // Remove potential HTML tags
    .trim()
    .slice(0, 50); // Limit length
};

export const sanitizeDomain = (domain: string): string => {
  return domain
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '') // Only allow alphanumeric, dots, hyphens
    .trim();
};

// URL validation and sanitization
export const sanitizeUrl = (url: string): string => {
  try {
    const parsed = new URL(url);
    // Only allow http and https protocols
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
};

// File type validation for uploads
export const allowedImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
export const allowedFileTypes = [
  ...allowedImageTypes,
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export const validateFileType = (mimeType: string): boolean => {
  return allowedFileTypes.includes(mimeType);
};

export const validateImageType = (mimeType: string): boolean => {
  return allowedImageTypes.includes(mimeType);
};

export const validateFileSize = (size: number, maxSize: number = 10 * 1024 * 1024): boolean => {
  return size > 0 && size <= maxSize; // Default 10MB limit
};