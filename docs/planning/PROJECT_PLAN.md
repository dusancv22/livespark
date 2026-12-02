# LiveSpark Project Plan

## Project Overview

LiveSpark is a real-time customer engagement platform designed as a cost-effective, self-hostable alternative to LiveChat.com. It enables businesses to integrate live chat functionality directly into their WordPress websites, facilitating instant communication between customers and support agents.

### Business Goals

- Provide a simple, performant live chat solution for WordPress sites
- Offer self-hosting capabilities via Supabase for data control
- Deliver enterprise-grade features at a fraction of the cost ($25-50/month)
- Create a developer-friendly, open architecture for customization

## Tech Stack

### Frontend - Customer Widget
- **Framework**: Preact (3KB runtime vs React's 45KB)
- **Language**: TypeScript (strict mode)
- **Build Tool**: Vite
- **Styling**: Tailwind CSS (purged for production)
- **Target Bundle Size**: <50KB compressed (critical requirement)

### Frontend - Agent Dashboard
- **Framework**: React 18
- **Language**: TypeScript (strict mode)
- **Build Tool**: Vite
- **Styling**: Tailwind CSS
- **UI Components**: shadcn/ui
- **State Management**: Zustand
- **Routing**: React Router v6

### Backend
- **Platform**: Supabase
  - **Database**: PostgreSQL with Row Level Security (RLS)
  - **Authentication**: Supabase Auth (JWT with refresh tokens)
  - **Real-time**: Supabase Realtime (WebSocket connections)
  - **Storage**: Supabase Storage (avatars, file attachments)
  - **Edge Functions**: Deno-based serverless functions
- **Client Library**: @supabase/supabase-js

### Development & Deployment
- **Version Control**: Git/GitHub (private repository)
- **IDE**: Cursor/VS Code
- **Package Manager**: pnpm (workspace monorepo)
- **CI/CD**: GitHub Actions
- **Hosting**:
  - Agent Dashboard: Vercel
  - Widget Bundle: Supabase Storage/CDN
  - Backend: Supabase Cloud

## Architecture

### Monorepo Structure
```
LiveSpark/
├── apps/
│   ├── widget/             # Preact customer chat widget
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── hooks/
│   │   │   ├── services/
│   │   │   └── utils/
│   │   └── vite.config.ts
│   │
│   ├── dashboard/          # React agent dashboard
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── hooks/
│   │   │   ├── store/
│   │   │   └── services/
│   │   └── vite.config.ts
│   │
│   └── embed-script/       # Vanilla JS loader (<5KB)
│       └── src/
│
├── packages/
│   ├── shared-types/       # TypeScript types/interfaces
│   ├── supabase-client/    # Configured Supabase client
│   └── utils/              # Shared utilities
│
├── supabase/
│   ├── migrations/         # Database migrations
│   ├── functions/          # Edge functions
│   └── seed/              # Development seed data
│
└── .github/
    └── workflows/          # CI/CD pipelines
```

## Database Schema

### Core Tables

#### 1. `agent_profiles`
```sql
CREATE TABLE agent_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  status agent_status_enum DEFAULT 'offline',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### 2. `websites`
```sql
CREATE TABLE websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id),
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  widget_settings_json JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### 3. `chat_sessions`
```sql
CREATE TABLE chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id UUID NOT NULL REFERENCES websites(id),
  visitor_identifier TEXT NOT NULL,
  visitor_metadata_json JSONB DEFAULT '{}',
  agent_id UUID REFERENCES auth.users(id),
  status chat_session_status_enum DEFAULT 'pending',
  initiated_at TIMESTAMPTZ DEFAULT NOW(),
  last_message_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  rating INTEGER CHECK (rating >= 1 AND rating <= 5),
  feedback_text TEXT
);
```

#### 4. `chat_messages`
```sql
CREATE TABLE chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES auth.users(id),
  sender_type message_sender_type_enum NOT NULL,
  content_type message_content_type_enum DEFAULT 'text',
  content_text TEXT,
  content_url TEXT,
  metadata_json JSONB DEFAULT '{}',
  timestamp TIMESTAMPTZ DEFAULT NOW()
);
```

### Indexes
```sql
CREATE INDEX idx_chat_sessions_website_id ON chat_sessions(website_id);
CREATE INDEX idx_chat_sessions_status ON chat_sessions(status);
CREATE INDEX idx_chat_messages_session_id ON chat_messages(session_id);
CREATE INDEX idx_chat_messages_timestamp ON chat_messages(timestamp);
```

### Row Level Security (RLS) Policies
- Agents can only access websites they own
- Agents can only view/manage chat sessions for their websites
- Visitors can only access their own active chat session
- Messages are accessible based on session permissions

## Security Requirements

### Authentication & Authorization
- JWT-based authentication with refresh token rotation
- Session timeout after 30 minutes of inactivity
- Two-factor authentication for agent accounts (Phase 2)
- API key authentication for widget-to-backend communication

### Data Protection
- All data encrypted at rest (Supabase default)
- TLS 1.3 for all data in transit
- Input sanitization and validation on all endpoints
- XSS protection via Content Security Policy (CSP)
- CSRF protection using double-submit cookies

### Rate Limiting
- Widget initialization: 10 requests per minute per IP
- Message sending: 30 messages per minute per session
- API endpoints: 100 requests per minute per authenticated user
- Implement exponential backoff for failed requests

### Security Headers
```javascript
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'
X-Frame-Options: SAMEORIGIN
X-Content-Type-Options: nosniff
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

## Performance Targets

### Widget Performance
- **Bundle Size**: <50KB compressed (critical)
- **Initial Load**: <100ms
- **Time to Interactive**: <200ms
- **Memory Footprint**: <10MB
- **CPU Usage**: <5% on idle

### Message Delivery
- **Send Latency**: <500ms (P95)
- **Receive Latency**: <500ms (P95)
- **Reconnection Time**: <3 seconds
- **Message Queue**: Support offline message delivery

### Dashboard Performance
- **Initial Load**: <2 seconds
- **Route Changes**: <100ms
- **API Response**: <300ms (P95)
- **Real-time Updates**: <500ms

### Scalability Targets
- Support 500 concurrent connections (Supabase Pro limit)
- Handle 1000 messages per minute
- Store 1 million messages per month
- 99.9% uptime SLA

## Implementation Timeline

### Phase 1: Foundation (Weeks 1-2)
- Set up Supabase project with RLS policies
- Configure CI/CD pipeline with GitHub Actions
- Implement authentication system
- Create base monorepo structure
- Set up development environment

### Phase 2: Core Messaging (Weeks 3-4)
- Implement WebSocket connection with retry logic
- Build message queue system
- Create database schema and migrations
- Develop real-time message synchronization
- Add connection state management

### Phase 3: MVP Development (Weeks 5-6)
- Build Preact widget (<50KB target)
- Create React agent dashboard
- Implement basic chat functionality
- Add visitor identification system
- Develop WordPress integration script

### Phase 4: Production Hardening (Weeks 7-8)
- Conduct security audit
- Optimize performance
- Implement comprehensive error handling
- Add monitoring and alerting
- Perform load testing

### Phase 5: Launch Preparation (Weeks 9-10)
- Complete documentation
- Final testing and bug fixes
- Set up production environment
- Deploy to production
- Create marketing materials

## CI/CD Pipeline

### GitHub Actions Workflows

#### Pull Request Checks
```yaml
- TypeScript compilation
- ESLint and Prettier validation
- Unit test execution (Vitest)
- Bundle size verification
- Security vulnerability scan
- Preview deployment creation
```

#### Main Branch Deployment
```yaml
- Run all PR checks
- Build production bundles
- Run E2E tests
- Deploy to staging
- Run smoke tests
- Deploy to production
- Verify deployment health
```

### Deployment Strategy
- **Development**: Automatic deployment on PR
- **Staging**: Automatic deployment on merge to main
- **Production**: Manual approval required
- **Rollback**: Automatic on health check failure

## Cost Management

### Supabase Pro Plan ($25/month base)
- **Database**: 8GB included (archive old data beyond 30 days)
- **Storage**: 100GB included (sufficient for avatars/files)
- **Realtime**: 500 concurrent connections included
- **Messages**: 5M realtime messages included
- **Edge Functions**: 2M invocations included

### Optimization Strategies
1. **Connection Management**:
   - Disconnect idle widgets after 5 minutes
   - Implement heartbeat instead of constant presence
   - Use connection pooling efficiently

2. **Data Management**:
   - Archive closed sessions older than 30 days
   - Compress message history
   - Implement pagination for historical data

3. **Caching Strategy**:
   - Cache static assets on CDN
   - Implement Redis for hot data (Phase 2)
   - Use browser caching effectively

### Estimated Monthly Costs
- **Low Traffic** (100 daily users): $25/month
- **Medium Traffic** (500 daily users): $35/month
- **High Traffic** (1000+ daily users): $50-75/month

## Testing Strategy

### Test Coverage Requirements
- **Unit Tests**: 80% minimum coverage
- **Integration Tests**: Critical paths covered
- **E2E Tests**: Main user journeys
- **Performance Tests**: Load and stress testing

### Testing Stack
- **Unit/Integration**: Vitest + React Testing Library
- **E2E**: Playwright
- **Load Testing**: k6
- **Security**: OWASP ZAP

### Test Scenarios
1. **Widget Tests**:
   - Bundle size verification
   - Cross-browser compatibility
   - Performance benchmarks
   - Error recovery

2. **Dashboard Tests**:
   - Authentication flows
   - Real-time message updates
   - Multi-conversation management
   - Agent status changes

3. **System Tests**:
   - 1000 concurrent users
   - Message delivery under load
   - Database failover
   - WebSocket reconnection

## Monitoring & Observability

### Application Monitoring
- **Error Tracking**: Sentry
- **Performance**: Web Vitals + Custom Metrics
- **Uptime**: UptimeRobot + Supabase monitoring
- **Real User Monitoring**: Google Analytics 4

### Key Metrics
- Chat initiation rate
- Message delivery time
- Agent response time
- Session duration
- Conversion rate
- Error rate
- Widget load performance

### Alerting Rules
- Error rate > 1% (Critical)
- Response time > 1 second (Warning)
- Concurrent connections > 450 (Warning)
- Database storage > 7GB (Warning)
- Failed deployments (Critical)

## Risk Mitigation

### Technical Risks
- **Widget Size Exceeding 50KB**: Use Preact, aggressive tree shaking
- **WebSocket Instability**: Implement robust reconnection logic
- **Database Performance**: Add proper indexes, use connection pooling
- **Security Vulnerabilities**: Regular audits, dependency updates

### Business Risks
- **Supabase Vendor Lock-in**: Design with abstraction layer
- **Scaling Beyond Free Tier**: Plan for revenue before growth
- **WordPress Compatibility**: Test with popular themes/plugins
- **Browser Support**: Progressive enhancement strategy

## Success Criteria

### Technical Metrics
- Widget bundle < 50KB compressed ✓
- Message delivery < 500ms (P95) ✓
- 99.9% uptime achieved ✓
- 80% test coverage maintained ✓

### Business Metrics
- 10 active installations in first month
- 95% customer satisfaction rating
- < $50/month operational costs
- 5-minute average response time

## Compliance & Privacy

### GDPR Compliance
- User consent for data collection
- Right to data export
- Right to deletion
- Data minimization principles
- Privacy by design

### Data Retention
- Active sessions: Indefinite
- Closed sessions: 90 days
- Archived data: 1 year
- Automatic anonymization after retention period

### Security Compliance
- Regular security audits
- Vulnerability disclosure program
- Incident response plan
- Data breach notification procedures