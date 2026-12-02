# Registration System Architecture

## Overview

This document describes the architectural design and implementation of the LiveSpark visitor registration system. The system is designed to capture visitor information before chat initiation while maintaining optimal performance, security, and user experience.

## Table of Contents

- [System Architecture](#system-architecture)
- [Component Design](#component-design)
- [Data Flow](#data-flow)
- [State Management](#state-management)
- [Real-time Communication](#real-time-communication)
- [Security Architecture](#security-architecture)
- [Performance Considerations](#performance-considerations)
- [Scalability Design](#scalability-design)
- [Integration Patterns](#integration-patterns)
- [Decision Records](#decision-records)

## System Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────┐
│            Browser (Client)            │
│  ┌─────────────────────────────────────┐│
│  │        Widget Layer (Preact)       ││
│  │  ┌─────────────────────────────────┐││
│  │  │      Registration Form         │││
│  │  │      - Input Validation        │││
│  │  │      - State Management        │││
│  │  │      - Error Handling          │││
│  │  └─────────────────────────────────┘││
│  │  ┌─────────────────────────────────┐││
│  │  │      Visitor Service           │││
│  │  │      - API Communication       │││
│  │  │      - Local Storage           │││
│  │  │      - Session Management      │││
│  │  └─────────────────────────────────┘││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↕ HTTPS/WebSocket
┌─────────────────────────────────────────┐
│              API Layer                 │
│  ┌─────────────────────────────────────┐│
│  │        Supabase Edge Functions     ││
│  │  ┌─────────────────────────────────┐││
│  │  │    visitor-registration.ts     │││
│  │  │    - Input Validation          │││
│  │  │    - Rate Limiting             │││
│  │  │    - Business Logic            │││
│  │  │    - Error Handling            │││
│  │  └─────────────────────────────────┘││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↕ SQL/Real-time
┌─────────────────────────────────────────┐
│             Data Layer                 │
│  ┌─────────────────────────────────────┐│
│  │         PostgreSQL Database        ││
│  │  ┌─────────────────────────────────┐││
│  │  │        visitors table          │││
│  │  │        - RLS Policies          │││
│  │  │        - Indexes               │││
│  │  │        - Triggers              │││
│  │  └─────────────────────────────────┘││
│  │  ┌─────────────────────────────────┐││
│  │  │      Realtime Engine           │││
│  │  │      - Change Streams          │││
│  │  │      - Event Broadcasting      │││
│  │  └─────────────────────────────────┘││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↕ Real-time Updates
┌─────────────────────────────────────────┐
│           Dashboard Layer              │
│  ┌─────────────────────────────────────┐│
│  │          React Dashboard           ││
│  │  ┌─────────────────────────────────┐││
│  │  │      CustomerInfo Component    │││
│  │  │      - Visitor Display         │││
│  │  │      - Lead Qualification      │││
│  │  │      - Real-time Updates       │││
│  │  └─────────────────────────────────┘││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
```

### Architecture Principles

1. **Separation of Concerns**: Clear boundaries between UI, business logic, and data layers
2. **Single Responsibility**: Each component has one well-defined purpose
3. **Dependency Inversion**: High-level modules don't depend on low-level modules
4. **Event-Driven Design**: Components communicate through events and reactive streams
5. **Progressive Enhancement**: System gracefully degrades if features are unavailable

## Component Design

### Widget Layer Components

#### 1. RegistrationForm Component

```typescript
interface RegistrationFormProps {
  onSubmit: (data: VisitorRegistrationData) => Promise<void>;
  onCancel?: () => void;
  loading?: boolean;
  error?: RegistrationError;
  initialData?: Partial<VisitorRegistrationData>;
}

interface RegistrationFormState {
  formData: {
    name: string;
    email: string;
  };
  validation: {
    name: ValidationState;
    email: ValidationState;
  };
  isSubmitting: boolean;
  hasInteracted: {
    name: boolean;
    email: boolean;
  };
}

// Component Architecture
class RegistrationForm extends Component<RegistrationFormProps, RegistrationFormState> {
  private validationService: ValidationService;
  private formRef: RefObject<HTMLFormElement>;
  
  // Lifecycle methods handle setup and cleanup
  // Event handlers manage user interactions
  // Validation methods provide real-time feedback
  // Render method provides accessible UI
}
```

**Design Patterns Used**:
- **Controlled Components**: All form inputs are controlled by React state
- **Validation Strategy Pattern**: Pluggable validation rules
- **Observer Pattern**: Form state changes trigger validation
- **Command Pattern**: Form actions are encapsulated as commands

#### 2. VisitorService Class

```typescript
interface VisitorService {
  // Registration methods
  registerVisitor(data: VisitorRegistrationData): Promise<RegisteredVisitor>;
  
  // Session management
  getStoredVisitor(): StoredVisitor | null;
  setStoredVisitor(visitor: StoredVisitor): void;
  clearStoredVisitor(): void;
  
  // Cookie management  
  getSessionCookie(): string | null;
  setSessionCookie(cookie: string): void;
  isSessionValid(): boolean;
  
  // Utility methods
  generateSessionCookie(): string;
  collectBrowserMetadata(): BrowserMetadata;
}

// Service Implementation
class VisitorServiceImpl implements VisitorService {
  private apiClient: APIClient;
  private storageService: StorageService;
  private cookieService: CookieService;
  
  // Implements business logic for visitor management
}
```

**Design Patterns Used**:
- **Service Layer Pattern**: Encapsulates business logic
- **Repository Pattern**: Abstracts data storage/retrieval
- **Factory Pattern**: Creates session cookies and metadata
- **Singleton Pattern**: Single instance per widget session

#### 3. Registration Store (Zustand)

```typescript
interface RegistrationStore {
  // State
  currentStep: 'initial' | 'form' | 'submitting' | 'success' | 'error';
  visitor: RegisteredVisitor | null;
  error: RegistrationError | null;
  formData: Partial<VisitorRegistrationData>;
  
  // Actions
  setStep: (step: RegistrationStore['currentStep']) => void;
  updateFormData: (data: Partial<VisitorRegistrationData>) => void;
  submitRegistration: (data: VisitorRegistrationData) => Promise<void>;
  clearError: () => void;
  reset: () => void;
  
  // Selectors
  isFormValid: () => boolean;
  getValidationErrors: () => ValidationError[];
  canSubmit: () => boolean;
}

// Store Implementation
const useRegistrationStore = create<RegistrationStore>()((set, get) => ({
  // State initialization and action implementations
}));
```

**Design Patterns Used**:
- **Flux Architecture**: Unidirectional data flow
- **Observer Pattern**: Components subscribe to state changes
- **Command Pattern**: Actions encapsulate state transitions
- **Memento Pattern**: State snapshots for undo functionality

### API Layer Components

#### 1. Edge Function Architecture

```typescript
// Function structure follows Clean Architecture principles
export default serve(async (req: Request) => {
  // Infrastructure layer - HTTP handling
  const corsHeaders = getCorsHeaders();
  const requestId = generateRequestId();
  
  // Application layer - Use case orchestration
  const useCase = new RegisterVisitorUseCase(
    new VisitorRepository(),
    new ValidationService(),
    new RateLimitingService()
  );
  
  try {
    // Domain layer - Business logic execution
    const result = await useCase.execute({
      request: await req.json(),
      metadata: extractMetadata(req)
    });
    
    // Infrastructure layer - Response formatting
    return formatResponse(result, corsHeaders);
    
  } catch (error) {
    // Error handling with proper status codes
    return handleError(error, requestId, corsHeaders);
  }
});
```

#### 2. Domain Services

```typescript
// Registration Domain Service
class RegistrationDomainService {
  constructor(
    private visitorRepo: VisitorRepository,
    private sessionService: SessionService,
    private notificationService: NotificationService
  ) {}
  
  async registerNewVisitor(
    data: VisitorRegistrationRequest
  ): Promise<RegisteredVisitor> {
    // Domain validation
    this.validateRegistrationData(data);
    
    // Check for existing visitor
    const existingVisitor = await this.visitorRepo.findByEmail(data.email);
    if (existingVisitor) {
      throw new DuplicateEmailError(data.email);
    }
    
    // Create visitor entity
    const visitor = Visitor.create({
      name: data.name,
      email: data.email,
      sessionCookie: SessionCookie.generate(),
      metadata: this.enrichMetadata(data.metadata)
    });
    
    // Persist to repository
    const savedVisitor = await this.visitorRepo.save(visitor);
    
    // Publish domain event
    await this.notificationService.publish(
      new VisitorRegisteredEvent(savedVisitor)
    );
    
    return savedVisitor;
  }
}
```

### Database Layer Design

#### 1. Entity Relationship Model

```sql
-- Core entities with relationships
CREATE TABLE visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    session_cookie TEXT UNIQUE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Relationship with chat sessions
ALTER TABLE chat_sessions 
ADD COLUMN visitor_uuid UUID REFERENCES visitors(id);

-- Audit trail for GDPR compliance
CREATE TABLE visitor_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visitor_id UUID REFERENCES visitors(id),
    action TEXT NOT NULL, -- 'create', 'update', 'delete', 'access'
    details JSONB DEFAULT '{}',
    performed_by UUID, -- agent or system
    performed_at TIMESTAMPTZ DEFAULT now(),
    ip_address INET,
    user_agent TEXT
);
```

#### 2. Data Access Patterns

```typescript
// Repository Pattern Implementation
interface VisitorRepository {
  findById(id: string): Promise<Visitor | null>;
  findByEmail(email: string): Promise<Visitor | null>;
  findBySessionCookie(cookie: string): Promise<Visitor | null>;
  save(visitor: Visitor): Promise<Visitor>;
  update(id: string, updates: Partial<Visitor>): Promise<Visitor>;
  delete(id: string): Promise<void>;
  findWithSessions(id: string): Promise<VisitorWithSessions | null>;
}

// Query Object Pattern for complex queries
class VisitorQuery {
  private filters: QueryFilter[] = [];
  private sorting: QuerySort[] = [];
  private pagination: QueryPagination | null = null;
  
  whereEmailDomain(domain: string): VisitorQuery {
    this.filters.push(new EmailDomainFilter(domain));
    return this;
  }
  
  whereCreatedAfter(date: Date): VisitorQuery {
    this.filters.push(new CreatedAfterFilter(date));
    return this;
  }
  
  sortByCreatedAt(direction: 'asc' | 'desc' = 'desc'): VisitorQuery {
    this.sorting.push(new CreatedAtSort(direction));
    return this;
  }
  
  paginate(offset: number, limit: number): VisitorQuery {
    this.pagination = new QueryPagination(offset, limit);
    return this;
  }
  
  async execute(repo: VisitorRepository): Promise<Visitor[]> {
    return repo.findByQuery(this);
  }
}
```

## Data Flow

### Registration Flow Sequence

```
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
│ Visitor │    │ Widget  │    │   API   │    │Database │    │Dashboard│
└─────────┘    └─────────┘    └─────────┘    └─────────┘    └─────────┘
     │             │             │             │             │
     │ Click chat  │             │             │             │
     │────────────►│             │             │             │
     │             │             │             │             │
     │             │ Show form   │             │             │
     │◄────────────│             │             │             │
     │             │             │             │             │
     │ Enter data  │             │             │             │
     │────────────►│             │             │             │
     │             │             │             │             │
     │             │ Validate    │             │             │
     │             │ inputs      │             │             │
     │             │             │             │             │
     │ Submit form │             │             │             │
     │────────────►│             │             │             │
     │             │             │             │             │
     │             │ POST /register           │             │
     │             │────────────►│             │             │
     │             │             │             │             │
     │             │             │ Validate &  │             │
     │             │             │ sanitize    │             │
     │             │             │             │             │
     │             │             │ INSERT visitor            │
     │             │             │────────────►│             │
     │             │             │             │             │
     │             │             │ Visitor     │             │
     │             │             │◄────────────│             │
     │             │             │             │             │
     │             │             │             │ Real-time   │
     │             │             │             │ event       │
     │             │             │             │────────────►│
     │             │             │             │             │
     │             │ 201 Created │             │             │
     │             │◄────────────│             │             │
     │             │ + cookie    │             │             │
     │             │             │             │             │
     │             │ Store local │             │             │
     │             │ + show chat │             │             │
     │             │             │             │             │
     │ Chat ready  │             │             │             │
     │◄────────────│             │             │             │
```

### Error Handling Flow

```
┌─────────┐    ┌─────────┐    ┌─────────┐
│ Widget  │    │   API   │    │Database │
└─────────┘    └─────────┘    └─────────┘
     │             │             │
     │ POST /register           │
     │────────────►│             │
     │             │             │
     │             │ Validate    │
     │             │ input       │
     │             │             │
     │             │ INSERT      │
     │             │────────────►│
     │             │             │
     │             │ Error       │
     │             │◄────────────│
     │             │ (e.g. duplicate)
     │             │             │
     │             │ Map error   │
     │             │ to user     │
     │             │ message     │
     │             │             │
     │ Error response            │
     │◄────────────│             │
     │ 409 Conflict│             │
     │             │             │
     │ Show error  │             │
     │ message     │             │
     │             │             │
     │ Retry logic │             │
     │ (optional)  │             │
```

## State Management

### Widget State Architecture

```typescript
// Central state management using Zustand
interface WidgetState {
  // Registration state
  registration: {
    status: 'idle' | 'loading' | 'success' | 'error';
    visitor: RegisteredVisitor | null;
    error: RegistrationError | null;
    formData: Partial<VisitorRegistrationData>;
  };
  
  // Chat state
  chat: {
    status: 'disconnected' | 'connecting' | 'connected';
    session: ChatSession | null;
    messages: ChatMessage[];
  };
  
  // UI state
  ui: {
    isOpen: boolean;
    currentView: 'button' | 'registration' | 'chat';
    theme: 'light' | 'dark' | 'auto';
  };
}

// State slices for better organization
const createRegistrationSlice: StateSlice<WidgetState, RegistrationSlice> = (set, get) => ({
  registration: {
    status: 'idle',
    visitor: null,
    error: null,
    formData: {},
  },
  
  // Actions
  setRegistrationStatus: (status) => 
    set((state) => ({ 
      registration: { ...state.registration, status } 
    })),
    
  updateFormData: (data) =>
    set((state) => ({
      registration: { 
        ...state.registration, 
        formData: { ...state.registration.formData, ...data }
      }
    })),
    
  submitRegistration: async (data) => {
    set((state) => ({ 
      registration: { ...state.registration, status: 'loading' } 
    }));
    
    try {
      const visitor = await VisitorService.register(data);
      set((state) => ({ 
        registration: { 
          ...state.registration, 
          status: 'success', 
          visitor,
          error: null
        } 
      }));
    } catch (error) {
      set((state) => ({ 
        registration: { 
          ...state.registration, 
          status: 'error', 
          error
        } 
      }));
    }
  }
});
```

### Dashboard State Architecture

```typescript
// Dashboard uses separate state management
interface DashboardState {
  // Active session state
  activeSession: {
    session: ChatSession | null;
    visitor: RegisteredVisitor | null;
    messages: ChatMessage[];
    isLoading: boolean;
  };
  
  // Visitor management state
  visitors: {
    list: RegisteredVisitor[];
    filters: VisitorFilters;
    pagination: PaginationState;
    selectedVisitor: RegisteredVisitor | null;
  };
  
  // Real-time updates
  realtime: {
    isConnected: boolean;
    subscriptions: RealtimeSubscription[];
    lastUpdate: Date | null;
  };
}

// Real-time state updates
const useRealtimeVisitorUpdates = (sessionId: string) => {
  const updateVisitor = useVisitorStore((state) => state.updateVisitor);
  
  useEffect(() => {
    const subscription = supabase
      .channel(`session:${sessionId}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'visitors',
        filter: `id=eq.${sessionId}`
      }, (payload) => {
        updateVisitor(payload.new as RegisteredVisitor);
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [sessionId, updateVisitor]);
};
```

## Real-time Communication

### WebSocket Architecture

```typescript
// Real-time visitor updates architecture
interface RealtimeService {
  // Connection management
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  
  // Subscription management
  subscribeToVisitorUpdates(visitorId: string, callback: (visitor: RegisteredVisitor) => void): Subscription;
  subscribeToRegistrationEvents(callback: (event: RegistrationEvent) => void): Subscription;
  unsubscribe(subscription: Subscription): void;
  
  // Event broadcasting
  broadcastVisitorUpdate(visitor: RegisteredVisitor): Promise<void>;
  broadcastRegistrationComplete(visitor: RegisteredVisitor): Promise<void>;
}

// Implementation using Supabase Realtime
class SupabaseRealtimeService implements RealtimeService {
  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private subscriptions = new Map<string, RealtimeSubscription>();
  
  async connect(): Promise<void> {
    this.channel = this.client.channel('visitor-updates');
    
    // Connection state monitoring
    this.channel.on('system', {}, (payload) => {
      console.log('Realtime status:', payload);
    });
    
    await this.channel.subscribe();
  }
  
  subscribeToVisitorUpdates(visitorId: string, callback: (visitor: RegisteredVisitor) => void): Subscription {
    if (!this.channel) throw new Error('Not connected');
    
    const subscription = this.channel.on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'visitors',
      filter: `id=eq.${visitorId}`
    }, (payload) => {
      callback(payload.new as RegisteredVisitor);
    });
    
    const subscriptionId = `visitor-${visitorId}`;
    this.subscriptions.set(subscriptionId, subscription);
    
    return {
      id: subscriptionId,
      unsubscribe: () => this.unsubscribe({ id: subscriptionId })
    };
  }
}
```

### Event-Driven Architecture

```typescript
// Domain events for registration system
abstract class DomainEvent {
  public readonly occurredAt: Date;
  public readonly aggregateId: string;
  
  constructor(aggregateId: string) {
    this.aggregateId = aggregateId;
    this.occurredAt = new Date();
  }
}

class VisitorRegisteredEvent extends DomainEvent {
  constructor(
    public readonly visitor: RegisteredVisitor,
    public readonly metadata: RegistrationMetadata
  ) {
    super(visitor.id);
  }
}

class VisitorUpdatedEvent extends DomainEvent {
  constructor(
    public readonly visitorId: string,
    public readonly changes: Partial<RegisteredVisitor>,
    public readonly previousData: RegisteredVisitor
  ) {
    super(visitorId);
  }
}

// Event handlers
interface EventHandler<T extends DomainEvent> {
  handle(event: T): Promise<void>;
}

class NotifyDashboardOnRegistration implements EventHandler<VisitorRegisteredEvent> {
  constructor(private realtimeService: RealtimeService) {}
  
  async handle(event: VisitorRegisteredEvent): Promise<void> {
    await this.realtimeService.broadcastRegistrationComplete(event.visitor);
  }
}

class UpdateAnalyticsOnRegistration implements EventHandler<VisitorRegisteredEvent> {
  constructor(private analyticsService: AnalyticsService) {}
  
  async handle(event: VisitorRegisteredEvent): Promise<void> {
    await this.analyticsService.trackEvent('visitor_registered', {
      visitorId: event.visitor.id,
      emailDomain: event.visitor.email.split('@')[1],
      referrer: event.metadata.referrer,
      registrationTime: event.occurredAt
    });
  }
}
```

## Security Architecture

### Defense in Depth Strategy

```
┌─────────────────────────────────────────┐
│         Security Layer 1: Client       │
│  ┌─────────────────────────────────────┐│
│  │  - Input Validation                ││
│  │  - XSS Prevention                  ││
│  │  │  - Content Security Policy     │││
│  │  │  - Input Sanitization          │││
│  │  - Rate Limiting (Client-side)     ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│        Security Layer 2: Transport     │
│  ┌─────────────────────────────────────┐│
│  │  - HTTPS/TLS 1.3                   ││
│  │  - Certificate Pinning             ││
│  │  - HSTS Headers                    ││
│  │  - Secure Cookies                  ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│        Security Layer 3: API           │
│  ┌─────────────────────────────────────┐│
│  │  - Authentication (JWT)            ││
│  │  - Rate Limiting (Server-side)     ││
│  │  - Input Validation & Sanitization ││
│  │  - SQL Injection Prevention        ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│        Security Layer 4: Database      │
│  ┌─────────────────────────────────────┐│
│  │  - Row Level Security (RLS)        ││
│  │  - Encryption at Rest              ││
│  │  - Audit Logging                   ││
│  │  - Data Anonymization              ││
│  └─────────────────────────────────────┘│
└─────────────────────────────────────────┘
```

### Access Control Matrix

| Role | Visitor Data Read | Visitor Data Write | Visitor Data Delete | Session Linking |
|------|-------------------|--------------------|--------------------|-----------------|
| **Anonymous User** | Own data only (via cookie) | Registration only | No | No |
| **Visitor** | Own data only (via cookie) | Own data only | Own data only | No |
| **Agent** | Associated visitors only | No | No | Yes |
| **Admin** | All visitors | All visitors | All visitors | Yes |
| **System** | All data | All data | All data | Yes |

## Performance Considerations

### Bundle Size Optimization

The registration system is designed to stay within the critical 50KB widget budget:

```typescript
// Bundle analysis results
interface BundleAnalysis {
  widget: {
    totalSize: '49.2KB'; // Within limit ✓
    components: {
      registrationForm: '4.1KB';
      visitorService: '2.3KB';
      validation: '1.8KB';
      storage: '1.2KB';
    };
  };
  
  optimizations: [
    'Tree-shaking enabled',
    'Dynamic imports for non-critical features',
    'SVG icons instead of icon fonts',
    'Shared utilities with main widget',
    'Tailwind CSS purging'
  ];
}
```

### Database Performance

```sql
-- Performance optimization indexes
-- Fast visitor lookups by email (most common query)
CREATE INDEX CONCURRENTLY idx_visitors_email_hash 
ON visitors USING hash(email);

-- Fast session cookie lookups (authentication)
CREATE INDEX CONCURRENTLY idx_visitors_session_cookie_active 
ON visitors(session_cookie) 
WHERE session_cookie IS NOT NULL 
AND created_at > NOW() - INTERVAL '30 days';

-- Efficient visitor-session joins
CREATE INDEX CONCURRENTLY idx_chat_sessions_visitor_website 
ON chat_sessions(visitor_uuid, website_id) 
WHERE visitor_uuid IS NOT NULL;

-- Email domain analysis queries
CREATE INDEX CONCURRENTLY idx_visitors_email_domain_gin 
ON visitors USING gin(split_part(email, '@', 2) gin_trgm_ops);
```

### Caching Strategy

```typescript
// Multi-level caching architecture
interface CacheStrategy {
  levels: {
    // Level 1: Browser cache (widget)
    browser: {
      localStorage: 'Visitor data (30 days)';
      sessionStorage: 'Form state (session)';
      httpCache: 'Static assets (1 year)';
    };
    
    // Level 2: CDN cache
    cdn: {
      staticAssets: 'Widget bundle, CSS (1 year)';
      apiResponses: 'Public visitor data (5 minutes)';
    };
    
    // Level 3: Application cache (dashboard)
    application: {
      memory: 'Active visitor data (5 minutes)';
      redis: 'Session data, rate limits (varies)';
    };
    
    // Level 4: Database cache
    database: {
      queryCache: 'Common queries (varies)';
      connectionPool: 'Database connections (persistent)';
    };
  };
}
```

## Scalability Design

### Horizontal Scaling Considerations

```typescript
// Microservices-ready architecture
interface ScalabilityDesign {
  services: {
    registrationService: {
      purpose: 'Handle visitor registration';
      scaling: 'Horizontal (stateless)';
      database: 'PostgreSQL (primary)';
      cache: 'Redis (distributed)';
    };
    
    visitorService: {
      purpose: 'Manage visitor data';
      scaling: 'Horizontal (stateless)';
      database: 'PostgreSQL (read replicas)';
      cache: 'Redis (distributed)';
    };
    
    notificationService: {
      purpose: 'Handle real-time updates';
      scaling: 'Horizontal (WebSocket sticky sessions)';
      messageQueue: 'Redis Pub/Sub';
      backup: 'Database polling fallback';
    };
  };
  
  dataPartitioning: {
    visitors: 'Partition by website_id or date';
    sessions: 'Partition by created_at (monthly)';
    messages: 'Partition by session_id hash';
  };
  
  loadBalancing: {
    strategy: 'Round-robin with health checks';
    stickySession: 'For WebSocket connections';
    failover: 'Automatic with circuit breakers';
  };
}
```

### Database Scaling Strategy

```sql
-- Partitioning strategy for large datasets
-- Partition visitors by creation date (monthly)
CREATE TABLE visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    session_cookie TEXT UNIQUE,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
) PARTITION BY RANGE (created_at);

-- Create partitions for current and future months
CREATE TABLE visitors_2024_01 PARTITION OF visitors
    FOR VALUES FROM ('2024-01-01') TO ('2024-02-01');
    
CREATE TABLE visitors_2024_02 PARTITION OF visitors
    FOR VALUES FROM ('2024-02-01') TO ('2024-03-01');

-- Automated partition management
CREATE OR REPLACE FUNCTION create_monthly_partition(table_name TEXT, start_date DATE)
RETURNS VOID AS $$
DECLARE
  partition_name TEXT;
  end_date DATE;
BEGIN
  end_date := start_date + INTERVAL '1 month';
  partition_name := table_name || '_' || to_char(start_date, 'YYYY_MM');
  
  EXECUTE format('CREATE TABLE IF NOT EXISTS %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
                 partition_name, table_name, start_date, end_date);
  
  -- Create indexes on new partition
  EXECUTE format('CREATE INDEX CONCURRENTLY IF NOT EXISTS %I ON %I(email)',
                 partition_name || '_email_idx', partition_name);
                 
  EXECUTE format('CREATE INDEX CONCURRENTLY IF NOT EXISTS %I ON %I(session_cookie) WHERE session_cookie IS NOT NULL',
                 partition_name || '_cookie_idx', partition_name);
END;
$$ LANGUAGE plpgsql;

-- Schedule automatic partition creation
SELECT cron.schedule('create-visitor-partitions', '0 0 25 * *', 
  'SELECT create_monthly_partition(''visitors'', date_trunc(''month'', CURRENT_DATE + INTERVAL ''1 month''));');
```

## Decision Records

### ADR-001: Widget Framework Selection (Preact vs React)

**Status**: Accepted  
**Date**: 2024-01-10  
**Context**: Need to choose framework for <50KB widget constraint  

**Decision**: Use Preact for widget, React for dashboard  

**Rationale**:
- Preact: ~3KB vs React: ~45KB
- Preact provides React-compatible API
- Bundle size is critical constraint
- Dashboard has no size constraints

**Consequences**:
- Positive: Meets size requirements, familiar API
- Negative: Some React features unavailable, separate build configs

### ADR-002: State Management Solution

**Status**: Accepted  
**Date**: 2024-01-12  
**Context**: Need lightweight state management for widget  

**Decision**: Use Zustand for both widget and dashboard  

**Rationale**:
- Minimal bundle size impact (~1KB)
- TypeScript-first design
- No providers needed
- Simple API for complex state

**Consequences**:
- Positive: Consistent patterns, small size, good DX
- Negative: Less ecosystem than Redux

### ADR-003: Real-time Communication Strategy

**Status**: Accepted  
**Date**: 2024-01-15  
**Context**: Need real-time visitor updates in dashboard  

**Decision**: Use Supabase Realtime with fallback polling  

**Rationale**:
- Integrated with existing database
- WebSocket-based, efficient
- Built-in reconnection handling
- Automatic filtering and security

**Consequences**:
- Positive: Real-time updates, integrated security
- Negative: Vendor lock-in, requires WebSocket support

### ADR-004: Session Management Approach

**Status**: Accepted  
**Date**: 2024-01-18  
**Context**: Need to identify returning visitors  

**Decision**: Use HTTP-only secure cookies + localStorage backup  

**Rationale**:
- Cookies survive browser restarts
- HTTP-only prevents XSS access
- localStorage as fallback for cookie-disabled users
- 30-day expiration balances UX and privacy

**Consequences**:
- Positive: Reliable visitor recognition, secure
- Negative: Privacy considerations, cookie consent complexity

### ADR-005: Database Schema Design

**Status**: Accepted  
**Date**: 2024-01-20  
**Context**: Need flexible visitor data storage  

**Decision**: Use JSONB metadata field with structured core fields  

**Rationale**:
- Core fields (name, email) are indexed and queryable
- JSONB allows flexible metadata without schema changes
- PostgreSQL JSONB has excellent performance
- Future-proof for additional data requirements

**Consequences**:
- Positive: Flexibility, performance, future-proof
- Negative: More complex queries for metadata fields

---

*Last Updated: August 14, 2025*  
*Version: 1.0*  
*Status: Implementation Complete*