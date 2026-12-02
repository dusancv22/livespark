// Input validation utilities
export const validateEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

export const validateDomain = (domain: string): boolean => {
  const domainRegex = /^([a-zA-Z0-9][a-zA-Z0-9-]*[a-zA-Z0-9]*\.)+[a-zA-Z]{2,}$/;
  return domainRegex.test(domain);
};

export const validateMessageContent = (content: string): boolean => {
  return content.trim().length > 0 && content.length <= 5000;
};

export const validateDisplayName = (name: string): boolean => {
  return name.trim().length >= 2 && name.length <= 50;
};

export const validateWebsiteName = (name: string): boolean => {
  return name.trim().length >= 3 && name.length <= 100;
};

// Rate limiting utilities
export class RateLimiter {
  private requests: Map<string, number[]> = new Map();

  constructor(
    private maxRequests: number,
    private windowMs: number
  ) {}

  isAllowed(key: string): boolean {
    const now = Date.now();
    const requests = this.requests.get(key) || [];
    
    // Remove expired requests
    const validRequests = requests.filter(time => now - time < this.windowMs);
    
    if (validRequests.length >= this.maxRequests) {
      return false;
    }
    
    validRequests.push(now);
    this.requests.set(key, validRequests);
    return true;
  }

  getRemainingRequests(key: string): number {
    const now = Date.now();
    const requests = this.requests.get(key) || [];
    const validRequests = requests.filter(time => now - time < this.windowMs);
    return Math.max(0, this.maxRequests - validRequests.length);
  }

  getResetTime(key: string): number {
    const requests = this.requests.get(key) || [];
    if (requests.length === 0) return 0;
    return requests[0] + this.windowMs;
  }
}

// Rate limiters for different operations
export const messageRateLimit = new RateLimiter(30, 60 * 1000); // 30 messages per minute
export const sessionRateLimit = new RateLimiter(10, 60 * 1000); // 10 sessions per minute
export const apiRateLimit = new RateLimiter(100, 60 * 1000); // 100 API calls per minute