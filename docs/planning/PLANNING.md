# PLANNING.md

## Project Overview

LiveSpark is a real-time customer engagement platform designed as a cost-effective, self-hostable alternative to LiveChat.com. It enables businesses to integrate live chat functionality directly into their WordPress websites, facilitating instant communication between customers and support agents.

**Primary Mission**: Provide enterprise-grade live chat capabilities at a fraction of the cost ($25-50/month) through Supabase-powered self-hosting, specifically optimized for WordPress integration.

**Key Value Propositions**:
- Self-hostable architecture for complete data control
- WordPress-optimized integration with minimal performance impact
- Open architecture allowing full customization
- Cost-effective scaling with transparent pricing
- Developer-friendly API and webhook system

## Technology Stack

### Frontend - Customer Widget (Critical Performance Constraints)
- **Framework**: Preact 10.x (3KB runtime vs React's 45KB)
- **Language**: TypeScript 5.x (strict mode)
- **Bundler**: Vite 5.x with aggressive optimization
- **Styling**: Tailwind CSS 3.x (purged for production)
- **Bundle Size**: <50KB compressed (CRITICAL REQUIREMENT - NON-NEGOTIABLE)
- **Memory Target**: <10MB footprint
- **Load Time**: <100ms to interactive

### Frontend - Agent Dashboard
- **Framework**: React 18.x
- **Language**: TypeScript 5.x (strict mode)  
- **Bundler**: Vite 5.x
- **UI Components**: shadcn/ui
- **State Management**: Zustand 4.x
- **Routing**: React Router 6.x
- **Styling**: Tailwind CSS 3.x
- **Bundle Target**: <500KB compressed

### Backend Infrastructure
- **Platform**: Supabase Cloud (PostgreSQL 15 + Realtime)
- **Database**: PostgreSQL with Row Level Security (RLS) enabled
- **Authentication**: Supabase Auth (JWT + refresh tokens)
- **Real-time**: Supabase Realtime WebSocket connections
- **Storage**: Supabase Storage for avatars/attachments
- **Edge Functions**: Deno runtime for serverless functions
- **Client**: @supabase/supabase-js 2.x

### Development & Deployment
- **Version Control**: GitHub (private repository)
- **Package Manager**: pnpm (workspace monorepo)
- **CI/CD**: GitHub Actions
- **Hosting**: 
  - Agent Dashboard: Vercel
  - Widget Bundle: Supabase Storage/CDN
  - Backend: Supabase Cloud

## User Personas

### Primary User - Small Business Owner
- **Description**: WordPress site owner running e-commerce or service business
- **Needs**: 
  - Immediate customer support capability
  - Cost-effective solution under $50/month
  - Easy WordPress integration without technical knowledge
  - Real-time notifications for new chats
- **Pain Points**:
  - Existing solutions too expensive (LiveChat $20+/agent/month)
  - Complex setup and maintenance requirements
  - Lack of data ownership and control
  - Poor mobile experience

### Secondary User - Customer Support Agent
- **Description**: Employee or contractor handling customer inquiries
- **Needs**:
  - Efficient multi-conversation management
  - Mobile-responsive dashboard
  - Quick response templates and shortcuts
  - Performance metrics and reporting
- **Pain Points**:
  - Juggling multiple conversation windows
  - Slow loading dashboards affecting productivity
  - Limited customization for brand consistency
  - Unreliable notifications

### Secondary User - Website Visitor/Customer
- **Description**: End-user seeking support or information
- **Needs**:
  - Instant access to help without friction
  - Fast loading chat widget (no page slowdown)
  - Mobile-optimized chat experience
  - Offline message capability
- **Pain Points**:
  - Slow-loading chat widgets affecting site performance
  - Difficult mobile chat experiences
  - Lost context when switching devices
  - No response when agents are offline

## Features

### Completed Features
- **Project Foundation**: Repository setup, monorepo architecture, comprehensive documentation structure *(Added 2025-01-08)*
- **Technical Architecture**: Complete tech stack decisions with performance budgets and security requirements *(Added 2025-01-08)*
- **Database Schema**: Full PostgreSQL schema design with RLS policies and performance indexes *(Added 2025-01-08)*

### In-Progress Features
- **Supabase Project Setup**: Creating production and development environments with proper configurations *(Status 2025-01-10: Planning phase)*
- **Database Implementation**: Implementing schema migrations and RLS policies *(Status 2025-01-10: Pending Supabase setup)*

### Planned Features

#### Phase 1: Foundation (Weeks 1-2)
- **Authentication System**: JWT-based auth with refresh token rotation
- **CI/CD Pipeline**: GitHub Actions with automated testing and deployment
- **Development Environment**: Local Supabase setup with hot reloading
- **Base Monorepo Structure**: Shared packages and workspace configuration

#### Phase 2: Core Messaging (Weeks 3-4)
- **WebSocket Connection Management**: Robust reconnection logic with exponential backoff
- **Message Queue System**: Offline message handling and delivery guarantees
- **Real-time Synchronization**: Multi-device message sync with conflict resolution
- **Connection State Management**: Online/offline indicators and presence system

#### Phase 3: MVP Development (Weeks 5-6)
- **Preact Chat Widget**: <50KB bundle with complete chat functionality
- **React Agent Dashboard**: Multi-conversation management interface
- **WordPress Integration**: One-click install script and admin panel
- **Visitor Identification**: Cookie-based session management and user tracking

#### Phase 4: Production Features (Weeks 7-8)
- **Advanced Chat Features**: File attachments, emoji support, message threading
- **Agent Management**: Status controls, routing rules, response templates
- **Analytics Dashboard**: Message volume, response times, conversion tracking
- **Mobile Optimization**: PWA features and native app-like experience

#### Phase 5: Enterprise Features (Weeks 9-10)
- **Advanced Routing**: Department-based routing and skill-based assignment
- **Integration APIs**: CRM webhooks and third-party service connections
- **Custom Branding**: White-label options and advanced customization
- **Performance Monitoring**: Real-time health dashboards and alerting

## Architecture

### System Architecture
**Monorepo Structure**:
```
LiveSpark/
├── apps/widget/            # Preact customer widget (<50KB)
├── apps/dashboard/         # React agent dashboard
├── apps/embed-script/      # Vanilla JS loader (<5KB)
├── packages/shared-types/  # TypeScript definitions
├── packages/supabase-client/ # Configured client
├── packages/utils/         # Shared utilities
├── supabase/              # Backend configuration
└── .github/workflows/     # CI/CD pipelines
```

**Communication Flow**:
1. WordPress site loads embed script (5KB)
2. Embed script loads widget on-demand (45KB)
3. Widget establishes WebSocket connection to Supabase
4. Real-time bidirectional communication via Supabase Realtime
5. Agent dashboard receives notifications and manages conversations

### Database Schema

#### Core Tables
- **`agent_profiles`**: Agent information and status management
- **`websites`**: Customer websites and widget configurations
- **`chat_sessions`**: Individual conversation sessions with metadata
- **`chat_messages`**: Message content with sender identification and timestamps

#### Key Relationships
- `websites` owned by `auth.users` (agents)
- `chat_sessions` belong to `websites` 
- `chat_messages` belong to `chat_sessions`
- `agent_profiles` extend `auth.users` with chat-specific data

#### Performance Optimizations
- Indexed by session_id, website_id, and timestamp
- Partitioned by month for message archival
- RLS policies for multi-tenant security

### API Structure

#### Public APIs (Widget)
- `POST /sessions/init` - Initialize new chat session
- `POST /messages/send` - Send message from visitor
- `GET /sessions/{id}/messages` - Retrieve message history
- `WebSocket /realtime` - Real-time message updates

#### Protected APIs (Dashboard)
- `GET /agent/sessions` - List active and pending sessions
- `POST /agent/messages/send` - Send message as agent
- `PUT /agent/status` - Update agent availability
- `GET /agent/analytics` - Performance metrics and reports

### Routing
- **Widget**: Single-page component with modal/embedded modes
- **Dashboard**: Multi-page React Router setup with protected routes
- **Authentication**: JWT-based with automatic refresh
- **Error Boundaries**: Graceful degradation for network failures

### State Management

#### Widget State (Zustand)
- **Connection State**: WebSocket status and reconnection logic
- **Message State**: Local message cache with optimistic updates
- **UI State**: Modal visibility, typing indicators, notification badges

#### Dashboard State (Zustand) 
- **Session Management**: Active conversations with real-time updates
- **Agent State**: Status, availability, and preference settings
- **Notification State**: Sound alerts, desktop notifications, badge counts

## Authentication System

### Agent Authentication
- **Primary Method**: Email/password with Supabase Auth
- **Session Management**: JWT tokens with 30-minute refresh cycle
- **Security**: Optional 2FA, password strength requirements
- **Recovery**: Email-based password reset with secure tokens

### Visitor Authentication
- **Method**: Anonymous sessions with persistent cookies
- **Session Duration**: 30 days for returning visitor recognition
- **Privacy**: No personal data collection without consent
- **Continuity**: Cross-device session transfer via email (optional)

### Security Measures
- **RLS Policies**: Comprehensive row-level security on all tables
- **Rate Limiting**: Per-IP and per-session limits with exponential backoff
- **Input Validation**: DOMPurify sanitization and schema validation
- **CSRF Protection**: Double-submit cookie pattern
- **CSP Headers**: Strict content security policy preventing XSS

## UI/UX Patterns

### Widget Design System
- **Theme**: Minimalist with customizable brand colors
- **Typography**: System fonts for performance (no web font loading)
- **Animations**: CSS transforms only (60fps target)
- **Accessibility**: WCAG 2.1 AA compliance with keyboard navigation
- **Mobile**: Touch-optimized with swipe gestures

### Dashboard Design System
- **Component Library**: shadcn/ui for consistency
- **Layout**: Sidebar navigation with responsive collapse
- **Data Tables**: Virtual scrolling for large conversation lists
- **Real-time Indicators**: Subtle animations for status changes
- **Dark Mode**: System preference detection with manual override

### Responsive Design
- **Widget**: Adaptive from 320px to desktop (modal and embedded modes)
- **Dashboard**: Breakpoints at 640px, 768px, 1024px, 1280px
- **Mobile-First**: Progressive enhancement approach
- **Touch Targets**: Minimum 44px for mobile interactions

## Business Rules

### Message Handling
- **Character Limits**: 2000 characters per message (prevents abuse)
- **File Attachments**: 10MB max, common formats only (images, documents)
- **Message Retention**: 90 days for closed sessions, indefinite for active
- **Spam Protection**: Rate limiting and content filtering

### Agent Availability
- **Status Types**: Online, Away, Busy, Offline
- **Auto-Away**: 5 minutes of inactivity
- **Session Assignment**: Round-robin for online agents
- **Maximum Sessions**: 5 concurrent conversations per agent

### Billing and Usage
- **Connection Limits**: 500 concurrent based on Supabase Pro
- **Message Volume**: 5M realtime messages per month included
- **Overage**: Automatic scaling with usage alerts at 80% capacity
- **Analytics**: Real-time usage dashboard for cost monitoring

## Integration Points

### WordPress Integration
- **Installation**: Plugin with one-click setup
- **Configuration**: Admin panel for widget customization
- **Theme Compatibility**: Works with all standard WordPress themes
- **Performance**: Minimal impact on site speed (<100ms load time)

### Third-Party Services
- **Email Notifications**: SMTP/SendGrid for offline message alerts
- **Analytics**: Google Analytics 4 event tracking
- **Monitoring**: Sentry for error tracking, UptimeRobot for availability
- **CRM Integration**: Webhook support for Salesforce, HubSpot, etc.

### API Integrations
- **Webhooks**: Real-time event notifications for external systems
- **REST API**: Full CRUD operations for session and message management
- **Realtime API**: WebSocket subscriptions for custom integrations
- **Embed API**: JavaScript SDK for custom implementations

## Performance Considerations

### Critical Performance Budgets
- **Widget Bundle Size**: <50KB compressed (monitored in CI/CD)
- **Widget Load Time**: <100ms to interactive
- **Message Latency**: <500ms P95 for send/receive
- **Dashboard Load**: <2 seconds initial, <100ms route changes
- **WebSocket Reconnection**: <3 seconds with exponential backoff

### Optimization Strategies
- **Bundle Splitting**: Lazy loading for non-critical features
- **CDN Caching**: Aggressive caching for static assets (1 year)
- **Image Optimization**: WebP with fallbacks, responsive sizing
- **Connection Pooling**: Efficient WebSocket connection management
- **Memory Management**: Garbage collection optimization, memory leak prevention

### Scalability Architecture
- **Database**: Read replicas for analytics queries
- **Caching**: Redis layer for hot data (Phase 2)
- **Rate Limiting**: Distributed rate limiting with Redis
- **Load Balancing**: Supabase handles automatically
- **Monitoring**: Real-time performance metrics and alerting

## Environment Variables

### Production Environment
```bash
# Supabase Configuration
VITE_SUPABASE_URL=https://project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

# Security
VITE_APP_ENV=production
CSP_REPORT_URI=https://report.livespark.com/csp
SENTRY_DSN=https://...

# Integration
SMTP_HOST=smtp.sendgrid.net
SMTP_USER=apikey
SMTP_PASS=SG...
WEBHOOK_SECRET=...
```

### Development Environment
```bash
# Local Supabase
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

# Debug Settings
VITE_APP_ENV=development
LOG_LEVEL=debug
DISABLE_CSP=true
```

## Testing Strategy

### Test Coverage Requirements
- **Unit Tests**: 80% minimum coverage (enforced in CI)
- **Integration Tests**: All critical user journeys covered
- **E2E Tests**: Complete workflows from widget to dashboard
- **Performance Tests**: Bundle size, load times, memory usage
- **Security Tests**: OWASP compliance, dependency scanning

### Testing Frameworks
- **Unit/Integration**: Vitest + React Testing Library
- **E2E**: Playwright with cross-browser testing
- **Performance**: Lighthouse CI, k6 for load testing
- **Security**: OWASP ZAP, Snyk for dependency scanning

### Critical Test Scenarios
- **Widget <50KB**: Bundle size verification in CI/CD pipeline
- **WebSocket Resilience**: Connection drop and recovery testing
- **Message Delivery**: Guaranteed delivery under various network conditions
- **Cross-Browser**: Chrome, Firefox, Safari, Edge compatibility
- **Mobile**: iOS Safari, Android Chrome responsive testing

## Deployment

### CI/CD Pipeline (GitHub Actions)
```yaml
Pull Request Workflow:
- TypeScript compilation
- ESLint/Prettier validation
- Unit test execution
- Bundle size verification (<50KB check)
- Security vulnerability scan
- Preview deployment

Production Workflow:
- All PR checks pass
- E2E test execution
- Build optimization
- Deploy to staging
- Smoke tests
- Manual production approval
- Health check verification
```

### Deployment Targets
- **Widget**: Supabase Storage with CDN distribution
- **Dashboard**: Vercel with automatic preview deployments  
- **Backend**: Supabase Cloud with managed infrastructure
- **Monitoring**: Automatic deployment health checks

### Rollback Strategy
- **Automatic**: Health check failures trigger immediate rollback
- **Manual**: One-click rollback to previous version
- **Database**: Migration rollback procedures documented
- **CDN**: Instant cache invalidation for emergency fixes

## Constraints & Non-Goals

### Technical Constraints
- **Widget Size Limit**: 50KB compressed is absolutely non-negotiable
- **Browser Support**: Modern browsers only (ES2020+), no IE support
- **Supabase Dependency**: Initially coupled to Supabase (abstraction layer for Phase 2)
- **WordPress Focus**: Optimized for WordPress, limited support for other platforms
- **Connection Limits**: 500 concurrent connections (Supabase Pro tier)

### Budget Constraints  
- **Monthly Budget**: $25-50/month maximum operational cost
- **Development**: Single developer optimization (simple architecture choices)
- **Third-Party Costs**: Minimize external service dependencies
- **Scaling**: Revenue must precede infrastructure scaling

### Explicit Non-Goals
- **Multi-Language Support**: English only in Phase 1
- **Voice/Video Chat**: Text messaging only
- **Advanced CRM Features**: Basic contact management only
- **White-Label Reselling**: Direct customer focus only
- **Enterprise SSO**: Standard authentication only

## Development Guidelines

### Code Standards
```typescript
// Naming Conventions
- Components: PascalCase (ChatWindow.tsx)
- Hooks: camelCase with 'use' prefix (useChatSession.ts)
- Services: camelCase (messageService.ts)
- Types: PascalCase (ChatTypes.ts)

// Component Structure
interface ComponentProps {
  prop: Type;
}

export const Component: React.FC<ComponentProps> = ({ prop }) => {
  // Component implementation
};
```

### Performance Guidelines
- **Bundle Analysis**: Regular bundle size monitoring with webpack-bundle-analyzer
- **Memory Profiling**: Chrome DevTools memory analysis for memory leaks
- **WebSocket Management**: Always implement cleanup in useEffect
- **Image Optimization**: All images compressed and properly sized
- **Code Splitting**: Lazy load non-critical components

### Security Guidelines
- **Input Sanitization**: DOMPurify for all user content
- **API Validation**: Schema validation on all endpoints
- **RLS Verification**: Test all database policies thoroughly
- **Dependency Updates**: Weekly security updates
- **Error Handling**: Never expose sensitive information in errors

## Success Metrics and KPIs

### Technical Success Metrics
- **Widget Performance**: <50KB bundle size, <100ms load time ✓ (target)
- **Message Latency**: <500ms P95 delivery time ✓ (target)
- **System Uptime**: 99.9% availability ✓ (target)
- **Test Coverage**: >80% maintained ✓ (target)
- **Security**: Zero critical vulnerabilities ✓ (target)

### Business Success Metrics
- **Customer Acquisition**: 10 active installations in first month
- **Customer Satisfaction**: 4.5+ star rating (95% satisfaction)
- **Response Time**: <5 minutes average agent response
- **Conversion Rate**: 15%+ visitor-to-customer conversion
- **Cost Efficiency**: <$50/month operational costs maintained

### User Experience Metrics
- **Widget Adoption**: >70% of visitors engage with chat
- **Session Completion**: >80% of chats result in resolved issue
- **Mobile Usage**: >50% of chats initiated on mobile devices
- **Return Visitors**: >30% return visitor chat engagement
- **Agent Productivity**: Handle 5+ concurrent conversations efficiently

### Performance Monitoring
- **Real-time Dashboards**: Grafana dashboards for system health
- **Error Tracking**: Sentry for application errors and performance
- **User Analytics**: Google Analytics 4 for usage patterns
- **Business Metrics**: Custom dashboard for KPI tracking
- **Cost Monitoring**: Supabase usage alerts at 80% capacity

## Current Implementation Status *(Updated 2025-01-10)*

### Phase 1: Foundation (In Planning)
- [x] **Project Documentation**: Comprehensive planning and architecture documentation complete
- [x] **Repository Setup**: GitHub repository with monorepo structure defined  
- [x] **Tech Stack Finalization**: All technology decisions made with rationale
- [x] **Database Schema**: Complete PostgreSQL schema with RLS policies designed
- [ ] **Supabase Project Setup**: Production and development environment creation
- [ ] **CI/CD Pipeline**: GitHub Actions workflows for testing and deployment
- [ ] **Authentication System**: JWT-based auth implementation
- [ ] **Development Environment**: Local Supabase setup with hot reloading

### Next Steps *(Priority Order)*
1. **Create Supabase Projects**: Set up production and development environments
2. **Implement Database Schema**: Deploy migrations with RLS policies
3. **Configure CI/CD**: GitHub Actions for automated testing and deployment
4. **Build Foundation**: Authentication system and base monorepo structure
5. **Begin Widget Development**: Start with core chat functionality in Preact

### Verification Notes
- *(Verification 2025-01-10: All documentation and planning completed)*
- *(Status 2025-01-10: Ready to begin technical implementation)*
- *(Architecture Review 2025-01-10: Tech stack validated against performance and budget constraints)*

---

*This PLANNING.md serves as the single source of truth for the LiveSpark project. All agents should reference this document for complete project context. Last updated: 2025-01-10*