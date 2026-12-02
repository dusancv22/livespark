/**
 * @fileoverview Visitor information display in the agent dashboard.
 * SessionManager and CustomerInfo render against the real chat store (seeded with
 * useChatStore.setState); only the Supabase client and network-bound actions are stubbed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ChatMessage, ChatSession, Visitor } from '@livespark/shared'

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    channel: vi.fn(),
    auth: { getUser: vi.fn() },
  },
}))

import { SessionManager } from '../SessionManager'
import { CustomerInfo } from '../chat/CustomerInfo'
import { useChatStore } from '../../store/chat-store'
import { formatDate, formatTime } from '../../lib/utils'

const initialChatState = useChatStore.getState()

const FIXED_ISO = '2024-06-15T12:00:00.000Z'

function makeSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    id: 'session-1',
    website_id: 'website-1',
    visitor_id: 'visitor-anon-1',
    agent_id: null,
    status: 'waiting',
    visitor_info: {},
    started_at: FIXED_ISO,
    ended_at: null,
    created_at: FIXED_ISO,
    updated_at: FIXED_ISO,
    ...overrides,
  }
}

function makeVisitor(overrides: Partial<Visitor> = {}): Visitor {
  return {
    id: 'visitor-123',
    name: 'Jane Smith',
    email: 'jane@example.com',
    created_at: FIXED_ISO,
    updated_at: FIXED_ISO,
    ...overrides,
  }
}

interface SeedEntry {
  session: ChatSession
  visitor?: Visitor | null
  messages?: ChatMessage[]
  lastActivity?: Date
  unreadCount?: number
}

/** Puts sessions into the real chat store, in the same shape loadSessions() produces. */
function seedSessions(entries: SeedEntry[]) {
  const sessions = new Map(
    entries.map(({ session, visitor = null, messages = [], lastActivity, unreadCount = 0 }) => [
      session.id,
      {
        session,
        messages,
        isTyping: false,
        lastActivity: lastActivity ?? new Date(session.updated_at),
        unreadCount,
        visitor,
      },
    ])
  )
  act(() => useChatStore.setState({ sessions }))
}

const stubs = {
  subscribeToAllSessions: vi.fn(),
  unsubscribe: vi.fn(),
  setActiveSession: vi.fn(),
  setAgentStatus: vi.fn(),
}

/** The clickable row for a session, found by the visitor name it shows. */
function getSessionRow(name: string | RegExp) {
  return screen.getByRole('button', { name: typeof name === 'string' ? new RegExp(name) : name })
}

/** The number shown above a label in the SessionManager stats bar (Total/Active/Waiting/Registered). */
function getStat(label: string) {
  return screen.getByText(label, { selector: 'div.text-xs.text-muted-foreground' }).previousElementSibling
}

describe('Visitor Display Components', () => {
  beforeEach(() => {
    stubs.unsubscribe = vi.fn()
    stubs.subscribeToAllSessions = vi.fn(() => stubs.unsubscribe)
    stubs.setActiveSession = vi.fn()
    stubs.setAgentStatus = vi.fn()

    // Fresh store; keep real selectors, stub the actions that would talk to Supabase
    useChatStore.setState(
      {
        ...initialChatState,
        sessions: new Map(),
        subscribeToAllSessions: stubs.subscribeToAllSessions,
        setActiveSession: stubs.setActiveSession,
        setAgentStatus: stubs.setAgentStatus,
      },
      true
    )
  })

  describe('SessionManager Visitor Display', () => {
    it('should display visitor names in the session list', () => {
      seedSessions([{ session: makeSession({ visitor_info: { name: 'John Doe' } }) }])

      render(<SessionManager />)

      expect(screen.getByText('John Doe')).toBeInTheDocument()
    })

    it('should prefer the registered visitor record over the session visitor_info', () => {
      seedSessions([
        {
          session: makeSession({ visitor_info: { name: 'Old Name', email: 'old@example.com' } }),
          visitor: makeVisitor({ name: 'Updated Name', email: 'updated@example.com' }),
        },
      ])

      render(<SessionManager />)

      expect(screen.getByText('Updated Name')).toBeInTheDocument()
      expect(screen.getByText('updated@example.com')).toBeInTheDocument()
      expect(screen.queryByText('Old Name')).not.toBeInTheDocument()
    })

    it('should display email addresses for registered visitors', () => {
      seedSessions([{ session: makeSession(), visitor: makeVisitor({ email: 'jane@example.com' }) }])

      render(<SessionManager />)

      expect(screen.getByText('jane@example.com')).toBeInTheDocument()
    })

    it('should show a Registered badge and count only visitors with a visitor record', () => {
      seedSessions([
        { session: makeSession({ id: 'session-1' }), visitor: makeVisitor({ name: 'Jane Smith' }) },
        {
          // visitor_uuid alone does not make a visitor registered; the store needs a visitor record
          session: makeSession({
            id: 'session-2',
            visitor_info: { name: 'Walk In', visitor_uuid: 'visitor-999' },
          }),
        },
      ])

      render(<SessionManager />)

      expect(within(getSessionRow('Jane Smith')).getByText('Registered')).toBeInTheDocument()
      expect(within(getSessionRow('Walk In')).queryByText('Registered')).not.toBeInTheDocument()
      expect(getStat('Registered')).toHaveTextContent('1')
    })

    it('should fall back to "Anonymous" when there is no visitor information', () => {
      seedSessions([{ session: makeSession({ visitor_info: undefined }) }])

      render(<SessionManager />)

      expect(screen.getByText('Anonymous')).toBeInTheDocument()
    })

    it('should handle sessions with partial visitor information', () => {
      seedSessions([
        { session: makeSession({ visitor_info: { name: 'John Doe', page_url: 'https://example.com' } }) },
      ])

      render(<SessionManager />)

      expect(screen.getByText('John Doe')).toBeInTheDocument()
      expect(screen.queryByText(/@/)).not.toBeInTheDocument() // no email row
      expect(screen.getByText('https://example.com')).toBeInTheDocument() // shown until a message arrives
    })

    it('should display session status badges and totals', () => {
      seedSessions([
        { session: makeSession({ id: 'session-1', status: 'waiting', visitor_info: { name: 'Waiting Visitor' } }) },
        {
          session: makeSession({
            id: 'session-2',
            status: 'active',
            agent_id: 'agent-123',
            visitor_info: { name: 'Active Visitor' },
          }),
        },
      ])

      render(<SessionManager />)

      expect(within(getSessionRow('Waiting Visitor')).getByText('waiting')).toBeInTheDocument()
      expect(within(getSessionRow('Active Visitor')).getByText('active')).toBeInTheDocument()
      expect(getStat('Waiting')).toHaveTextContent('1')
      expect(getStat('Active')).toHaveTextContent('1')
      expect(getStat('Total')).toHaveTextContent('2')
    })

    it('should select a session when its row is clicked', async () => {
      const onSessionSelect = vi.fn()
      seedSessions([{ session: makeSession({ id: 'session-123', visitor_info: { name: 'John Doe' } }) }])
      const user = userEvent.setup()

      render(<SessionManager onSessionSelect={onSessionSelect} />)
      await user.click(getSessionRow('John Doe'))

      expect(stubs.setActiveSession).toHaveBeenCalledWith('session-123')
      expect(onSessionSelect).toHaveBeenCalledWith('session-123')
    })

    it('should show the time of the last activity', () => {
      const lastActivity = new Date('2024-06-15T09:41:00.000Z')
      seedSessions([{ session: makeSession({ visitor_info: { name: 'Recent Visitor' } }), lastActivity }])

      render(<SessionManager />)

      expect(within(getSessionRow('Recent Visitor')).getByText(formatTime(lastActivity.toISOString()))).toBeInTheDocument()
    })

    it('should show an empty state when there are no sessions', () => {
      render(<SessionManager />)

      expect(screen.getByText('No active sessions')).toBeInTheDocument()
    })

    it('should subscribe to session updates on mount and unsubscribe on unmount', () => {
      const { unmount } = render(<SessionManager />)

      expect(stubs.subscribeToAllSessions).toHaveBeenCalledTimes(1)
      expect(stubs.unsubscribe).not.toHaveBeenCalled()

      unmount()

      expect(stubs.unsubscribe).toHaveBeenCalledTimes(1)
    })
  })

  describe('CustomerInfo Component', () => {
    it('should display visitor details from the visitor record', () => {
      const session = makeSession({ id: 'session-1' })
      seedSessions([{ session, visitor: makeVisitor({ name: 'Alice Johnson', email: 'alice@example.com' }) }])

      render(<CustomerInfo session={session} />)

      expect(screen.getByRole('heading', { name: 'Alice Johnson' })).toBeInTheDocument()
      expect(screen.getAllByText('alice@example.com').length).toBeGreaterThan(0)
    })

    it('should show page and referrer information', () => {
      const session = makeSession({
        visitor_info: {
          name: 'Bob Wilson',
          page_url: 'https://example.com/contact',
          page_title: 'Contact Us',
          referrer: 'https://google.com',
        },
      })

      render(<CustomerInfo session={session} />)

      expect(screen.getByText('Contact Us')).toBeInTheDocument()
      expect(screen.getByText('https://example.com/contact')).toBeInTheDocument()
      expect(screen.getByText('https://google.com')).toBeInTheDocument()
    })

    it('should display lead qualification indicators for registered visitors', () => {
      const session = makeSession({ visitor_info: { page_url: 'https://example.com/pricing' } })
      seedSessions([{ session, visitor: makeVisitor({ name: 'Sales Lead', email: 'lead@bigcompany.com' }) }])

      render(<CustomerInfo session={session} />)

      expect(screen.getByText('High-Value Lead')).toBeInTheDocument()
      expect(screen.getByText('Domain: bigcompany.com')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Qualify Lead/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Send Follow-up Email/ })).toBeInTheDocument()
    })

    it('should handle missing visitor information gracefully', () => {
      render(<CustomerInfo session={makeSession({ visitor_info: undefined })} />)

      expect(screen.getByRole('heading', { name: 'Anonymous' })).toBeInTheDocument()
      expect(screen.queryByText('Contact Information')).not.toBeInTheDocument()
      expect(screen.queryByText('Technical Info')).not.toBeInTheDocument()
    })

    it('should show when the session started and ended', () => {
      const startedAt = '2024-06-15T10:00:00.000Z'
      const endedAt = '2024-06-15T10:30:00.000Z'

      render(<CustomerInfo session={makeSession({ started_at: startedAt, ended_at: endedAt })} />)

      expect(screen.getByText('Started').nextElementSibling).toHaveTextContent(
        `${formatDate(startedAt)} at ${formatTime(startedAt)}`
      )
      expect(screen.getByText('Ended').nextElementSibling).toHaveTextContent(
        `${formatDate(endedAt)} at ${formatTime(endedAt)}`
      )
    })

    it('should indicate visitor registration status', () => {
      const registered = makeSession({ id: 'session-1' })
      const anonymous = makeSession({ id: 'session-2', visitor_info: { page_url: 'https://example.com' } })
      seedSessions([{ session: registered, visitor: makeVisitor({ name: 'Registered Customer' }) }, { session: anonymous }])

      const { rerender } = render(<CustomerInfo session={registered} />)
      expect(screen.getByText('Registered User')).toBeInTheDocument()

      rerender(<CustomerInfo session={anonymous} />)
      expect(screen.queryByText('Registered User')).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Anonymous' })).toBeInTheDocument()
    })

    it('should display visitor location when available', () => {
      render(<CustomerInfo session={makeSession({ visitor_info: { name: 'Located User', location: 'New York, NY' } })} />)

      expect(screen.getByText('New York, NY')).toBeInTheDocument()
    })

    it('should show the browser user agent', () => {
      const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X)'

      render(<CustomerInfo session={makeSession({ visitor_info: { name: 'Mobile User', user_agent: userAgent } })} />)

      expect(screen.getByText('Browser')).toBeInTheDocument()
      expect(screen.getByText(userAgent)).toBeInTheDocument()
    })

    it('should update when the visitor information changes', () => {
      const before = makeSession({ visitor_info: { name: 'Initial Name', email: 'initial@example.com' } })
      const after = makeSession({ visitor_info: { name: 'Updated Name', email: 'updated@example.com' } })

      const { rerender } = render(<CustomerInfo session={before} />)
      expect(screen.getByRole('heading', { name: 'Initial Name' })).toBeInTheDocument()

      rerender(<CustomerInfo session={after} />)
      expect(screen.getByRole('heading', { name: 'Updated Name' })).toBeInTheDocument()
      expect(screen.getAllByText('updated@example.com').length).toBeGreaterThan(0)
      expect(screen.queryByText('initial@example.com')).not.toBeInTheDocument()
    })
  })

  describe('Visitor Display Edge Cases', () => {
    it('should render extremely long visitor names in full', () => {
      const longName = 'A'.repeat(100)

      render(<CustomerInfo session={makeSession({ visitor_info: { name: longName } })} />)

      expect(screen.getByRole('heading', { name: longName })).toBeInTheDocument()
    })

    it('should render special characters in visitor names as text', () => {
      const name = "José María O'Connor-Smith <b>"

      render(<CustomerInfo session={makeSession({ visitor_info: { name } })} />)

      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
      expect(document.querySelector('b')).toBeNull() // not interpreted as markup
    })

    it('should show malformed email addresses without a domain line', () => {
      render(<CustomerInfo session={makeSession({ visitor_info: { name: 'Test User', email: 'not-an-email' } })} />)

      expect(screen.getAllByText('not-an-email').length).toBeGreaterThan(0)
      expect(screen.queryByText(/^Domain:/)).not.toBeInTheDocument()
    })

    it('should fall back gracefully when visitor_info fields are null', () => {
      const session = makeSession({
        visitor_info: { name: null, email: null, visitor_uuid: 'visitor-123' } as unknown as ChatSession['visitor_info'],
      })

      render(<CustomerInfo session={session} />)

      expect(screen.getByRole('heading', { name: 'Anonymous' })).toBeInTheDocument()
      expect(screen.queryByText('null')).not.toBeInTheDocument()
    })

    it('should label a session that started moments ago as "Today"', () => {
      const startedAt = new Date(Date.now() - 30 * 1000).toISOString()

      render(<CustomerInfo session={makeSession({ started_at: startedAt })} />)

      expect(screen.getByText('Started').nextElementSibling).toHaveTextContent(`Today at ${formatTime(startedAt)}`)
    })

    it('should show older sessions with a full local date and 24h time', () => {
      const startedAt = '2024-01-01T12:00:00Z'

      render(<CustomerInfo session={makeSession({ started_at: startedAt })} />)

      const started = screen.getByText('Started').nextElementSibling
      expect(started).toHaveTextContent(/^[A-Z][a-z]{2} \d{1,2}, 20\d{2} at \d{2}:\d{2}$/)
      expect(started).toHaveTextContent(`${formatDate(startedAt)} at ${formatTime(startedAt)}`)
    })
  })

  describe('Visitor Display Performance', () => {
    it('should render every session in a large list', () => {
      seedSessions(
        Array.from({ length: 100 }, (_, i) => ({
          session: makeSession({ id: `session-${i}`, visitor_id: `visitor-${i}` }),
          visitor: makeVisitor({ id: `visitor-${i}`, name: `User ${i}`, email: `user${i}@example.com` }),
        }))
      )

      render(<SessionManager />)

      expect(screen.getByText('User 0')).toBeInTheDocument()
      expect(screen.getByText('User 99')).toBeInTheDocument()
      expect(getStat('Total')).toHaveTextContent('100')
    })

    it('should keep up with frequent session updates', () => {
      render(<SessionManager />)

      for (let i = 0; i < 10; i++) {
        seedSessions([{ session: makeSession({ id: `session-${i}`, visitor_info: { name: `Updated User ${i}` } }) }])
      }

      expect(screen.getByText('Updated User 9')).toBeInTheDocument()
      expect(screen.queryByText('Updated User 8')).not.toBeInTheDocument()
    })
  })

  describe('Accessibility for Visitor Display', () => {
    it('should expose the customer name as a heading', () => {
      render(<CustomerInfo session={makeSession({ visitor_info: { name: 'Accessible User' } })} />)

      expect(screen.getByRole('heading', { name: 'Accessible User' })).toBeInTheDocument()
    })

    it('should update the visible status when the session status changes', () => {
      const { rerender } = render(<CustomerInfo session={makeSession({ status: 'waiting' })} />)
      expect(screen.getByText('waiting')).toBeInTheDocument()

      rerender(<CustomerInfo session={makeSession({ status: 'active' })} />)
      expect(screen.getByText('active')).toBeInTheDocument()
      expect(screen.queryByText('waiting')).not.toBeInTheDocument()
    })

    it('should let keyboard users select a session with Enter', async () => {
      seedSessions([{ session: makeSession({ id: 'session-kb', visitor_info: { name: 'Keyboard User' } }) }])
      const user = userEvent.setup()
      render(<SessionManager />)
      const row = getSessionRow('Keyboard User')

      row.focus()
      expect(row).toHaveFocus()
      await user.keyboard('{Enter}')

      expect(stubs.setActiveSession).toHaveBeenCalledWith('session-kb')
    })
  })
})
