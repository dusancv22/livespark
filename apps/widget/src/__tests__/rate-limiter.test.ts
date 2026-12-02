import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/supabase-client', () => {
  const mockQuery = {
    insert: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({
      data: {
        id: 'session-1',
        website_id: 'site-a',
        visitor_id: 'visitor-1',
        status: 'waiting',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    }),
  };

  const mockFrom = vi.fn(() => mockQuery);

  return {
    supabase: {
      from: mockFrom,
    },
  };
});

import { ChatService } from '../services/chat';

describe('ChatService rate limiting', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('limits sessions per website key', async () => {
    const createForWebsite = (websiteId: string) =>
      ChatService.createSession({ website_id: websiteId });

    await Promise.all([
      createForWebsite('site-a'),
      createForWebsite('site-a'),
      createForWebsite('site-a'),
      createForWebsite('site-a'),
      createForWebsite('site-a'),
    ]);

    await expect(createForWebsite('site-a')).rejects.toThrow('Too many session attempts');
    await expect(createForWebsite('site-b')).resolves.toBeDefined();
  });
});
