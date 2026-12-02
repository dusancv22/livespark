/**
 * @fileoverview Visitor handling in the dashboard chat store (src/store/chat-store.ts):
 * visitor extraction in loadSessions(), getSessionVisitor(), isRegisteredVisitor() and the
 * useRegisteredSessions / useSessionVisitors selectors. Only the Supabase client is mocked.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ChatSession, Visitor } from '@livespark/shared'

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    auth: { getUser: vi.fn() },
    from: vi.fn(),
    channel: vi.fn(),
  },
}))

vi.mock('../../lib/supabase', () => ({ supabase: supabaseMock }))

import { useChatStore, useRegisteredSessions, useSessionVisitors } from '../chat-store'

const initialChatState = useChatStore.getState()
const state = () => useChatStore.getState()

const SESSION_CREATED = '2024-06-15T10:00:00.000Z'
const SESSION_UPDATED = '2024-06-15T10:05:00.000Z'

function makeSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    id: 'session-1',
    website_id: 'website-1',
    visitor_id: 'visitor-anon-1',
    agent_id: null,
    status: 'waiting',
    visitor_info: {},
    started_at: SESSION_CREATED,
    created_at: SESSION_CREATED,
    updated_at: SESSION_UPDATED,
    ...overrides,
  }
}

function makeVisitor(overrides: Partial<Visitor> = {}): Visitor {
  return {
    id: 'visitor-123',
    name: 'John Doe',
    email: 'john@example.com',
    created_at: '2024-06-01T09:00:00.000Z',
    updated_at: '2024-06-01T09:00:00.000Z',
    ...overrides,
  }
}

/** Seeds the store with SessionData entries shaped like loadSessions() output. */
function seed(entries: Array<{ session: ChatSession; visitor?: Visitor | null }>) {
  act(() =>
    useChatStore.setState({
      sessions: new Map(
        entries.map(({ session, visitor = null }) => [
          session.id,
          { session, messages: [], isTyping: false, lastActivity: new Date(session.updated_at), unreadCount: 0, visitor },
        ])
      ),
    })
  )
}

/** Chainable chat_sessions query: select().in().order().limit() resolves with `result`. */
interface SessionsQueryMock {
  select: Mock
  in: Mock
  order: Mock
  limit: Mock
}

function createSessionsQuery(result: { data: unknown; error: unknown }): SessionsQueryMock {
  const query: SessionsQueryMock = {
    select: vi.fn(() => query),
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => Promise.resolve(result)),
  }
  return query
}

describe('Dashboard Visitor Store', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    supabaseMock.auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'agent-123' } }, error: null })
    supabaseMock.from.mockReset()

    // Fresh store with the realtime side effects of loadSessions() stubbed out
    useChatStore.setState(
      {
        ...initialChatState,
        sessions: new Map(),
        subscribeToAllSessions: vi.fn(() => vi.fn()),
        connectToSession: vi.fn(() => Promise.resolve()),
      },
      true
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('getSessionVisitor', () => {
    it('should return the visitor record attached to a session', () => {
      const visitor = makeVisitor()
      seed([{ session: makeSession({ id: 'session-1' }), visitor }])

      expect(state().getSessionVisitor('session-1')).toEqual(visitor)
    })

    it('should return null for anonymous sessions and unknown session ids', () => {
      seed([{ session: makeSession({ id: 'session-1' }) }])

      expect(state().getSessionVisitor('session-1')).toBeNull()
      expect(state().getSessionVisitor('does-not-exist')).toBeNull()
    })
  })

  describe('isRegisteredVisitor', () => {
    it('should be true when the visitor record has both name and email', () => {
      seed([{ session: makeSession({ id: 'session-1' }), visitor: makeVisitor() }])

      expect(state().isRegisteredVisitor('session-1')).toBe(true)
    })

    it.each([
      ['missing email', { email: '' }],
      ['missing name', { name: '' }],
    ])('should be false when the visitor record is %s', (_label, overrides) => {
      seed([{ session: makeSession({ id: 'session-1' }), visitor: makeVisitor(overrides) }])

      expect(state().isRegisteredVisitor('session-1')).toBe(false)
    })

    it('should be false for anonymous sessions even if visitor_info has contact details', () => {
      seed([
        {
          session: makeSession({
            id: 'session-1',
            visitor_info: { name: 'John Doe', email: 'john@example.com', visitor_uuid: 'visitor-123' },
          }),
        },
      ])

      expect(state().isRegisteredVisitor('session-1')).toBe(false)
      expect(state().isRegisteredVisitor('does-not-exist')).toBe(false)
    })
  })

  describe('loadSessions visitor extraction', () => {
    it('should only load waiting/active sessions, newest first, capped at maxConcurrentSessions', async () => {
      const query = createSessionsQuery({ data: [], error: null })
      supabaseMock.from.mockReturnValue(query)

      await state().loadSessions()

      expect(supabaseMock.from).toHaveBeenCalledWith('chat_sessions')
      expect(query.in).toHaveBeenCalledWith('status', ['waiting', 'active'])
      expect(query.order).toHaveBeenCalledWith('updated_at', { ascending: false })
      expect(query.limit).toHaveBeenCalledWith(state().maxConcurrentSessions)
    })

    it('should use the joined visitors row when present, in preference to visitor_info', async () => {
      const joinedVisitor = makeVisitor({ name: 'Updated Name', email: 'updated@example.com' })
      supabaseMock.from.mockReturnValue(
        createSessionsQuery({
          data: [
            {
              ...makeSession({
                id: 'session-1',
                visitor_info: { name: 'Old Name', email: 'old@example.com', visitor_uuid: 'visitor-123' },
              }),
              visitors: [joinedVisitor],
              chat_messages: [],
            },
          ],
          error: null,
        })
      )

      await state().loadSessions()

      expect(state().getSessionVisitor('session-1')).toEqual(joinedVisitor)
      expect(state().isRegisteredVisitor('session-1')).toBe(true)
      expect(state().error).toBeNull()
    })

    it('should build the visitor from visitor_info when it has visitor_uuid, name and email', async () => {
      const visitorInfo = {
        name: 'Jane Smith',
        email: 'jane@example.com',
        visitor_uuid: 'visitor-456',
        registered_at: '2024-06-15T09:59:00.000Z',
      }
      supabaseMock.from.mockReturnValue(
        createSessionsQuery({
          data: [{ ...makeSession({ id: 'session-2', visitor_info: visitorInfo }), visitors: [], chat_messages: [] }],
          error: null,
        })
      )

      await state().loadSessions()

      expect(state().getSessionVisitor('session-2')).toEqual({
        id: 'visitor-456',
        name: 'Jane Smith',
        email: 'jane@example.com',
        created_at: '2024-06-15T09:59:00.000Z',
        updated_at: SESSION_UPDATED,
        metadata: visitorInfo,
      })
    })

    it('should use the session creation time when visitor_info has no registered_at', async () => {
      supabaseMock.from.mockReturnValue(
        createSessionsQuery({
          data: [
            {
              ...makeSession({
                id: 'session-3',
                visitor_info: { name: 'Jane Smith', email: 'jane@example.com', visitor_uuid: 'visitor-456' },
              }),
              chat_messages: [],
            },
          ],
          error: null,
        })
      )

      await state().loadSessions()

      expect(state().getSessionVisitor('session-3')?.created_at).toBe(SESSION_CREATED)
    })

    it.each([
      ['no visitor_uuid', { name: 'Jane Smith', email: 'jane@example.com' }],
      ['no email', { name: 'Jane Smith', visitor_uuid: 'visitor-456' }],
      ['no name', { email: 'jane@example.com', visitor_uuid: 'visitor-456' }],
      ['no visitor_info at all', undefined],
    ])('should treat a session with %s as anonymous', async (_label, visitorInfo) => {
      supabaseMock.from.mockReturnValue(
        createSessionsQuery({
          data: [{ ...makeSession({ id: 'session-4', visitor_info: visitorInfo }), chat_messages: [] }],
          error: null,
        })
      )

      await state().loadSessions()

      expect(state().getSessionData('session-4')).toBeDefined()
      expect(state().getSessionVisitor('session-4')).toBeNull()
      expect(state().isRegisteredVisitor('session-4')).toBe(false)
    })

    it('should retry without the visitors join when the visitors table is missing', async () => {
      const withJoin = createSessionsQuery({ data: null, error: { message: 'relation "visitors" does not exist' } })
      const fallback = createSessionsQuery({
        data: [
          {
            ...makeSession({
              id: 'session-5',
              visitor_info: { name: 'Jane Smith', email: 'jane@example.com', visitor_uuid: 'visitor-456' },
            }),
            chat_messages: [],
          },
        ],
        error: null,
      })
      supabaseMock.from.mockReturnValueOnce(withJoin).mockReturnValueOnce(fallback)

      await state().loadSessions()

      expect(supabaseMock.from).toHaveBeenCalledTimes(2)
      expect(String(withJoin.select.mock.calls[0][0])).toContain('visitors')
      expect(String(fallback.select.mock.calls[0][0])).not.toContain('visitors')
      expect(state().error).toBeNull()
      expect(state().getSessionVisitor('session-5')?.id).toBe('visitor-456')
    })

    it('should refuse to load sessions when the agent is not authenticated', async () => {
      supabaseMock.auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error('JWT expired') })

      await state().loadSessions()

      expect(supabaseMock.from).not.toHaveBeenCalled()
      expect(state().error).toBe('Authentication failed. Please sign in again.')
      expect(state().sessions.size).toBe(0)
      expect(state().loading).toBe(false)
    })

    it('should report database errors without loading partial data', async () => {
      supabaseMock.from.mockReturnValue(createSessionsQuery({ data: null, error: { message: 'permission denied' } }))

      await state().loadSessions()

      expect(state().error).toBe('Failed to load sessions: permission denied')
      expect(state().sessions.size).toBe(0)
      expect(state().loading).toBe(false)
    })
  })

  describe('visitor selectors', () => {
    beforeEach(() => {
      seed([
        { session: makeSession({ id: 'registered' }), visitor: makeVisitor({ id: 'visitor-1' }) },
        { session: makeSession({ id: 'partial' }), visitor: makeVisitor({ id: 'visitor-2', email: '' }) },
        { session: makeSession({ id: 'anonymous' }) },
      ])
    })

    it('useRegisteredSessions should return only sessions with a registered visitor', () => {
      const { result } = renderHook(() => useRegisteredSessions())

      expect(result.current.map((s) => s.id)).toEqual(['registered'])
    })

    it('useSessionVisitors should pair every session that has a visitor record with it', () => {
      const { result } = renderHook(() => useSessionVisitors())

      expect(result.current.map(({ session, visitor }) => [session.id, visitor.id])).toEqual([
        ['registered', 'visitor-1'],
        ['partial', 'visitor-2'],
      ])
    })
  })
})
