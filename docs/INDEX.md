# LiveSpark Documentation Index

## 🚀 Quick Start
- [Database Setup](database/setup/DATABASE_SETUP.md) - Initial database configuration
- [Development Setup](development/setup/SUPABASE_MCP.md) - Local development environment
- [Dashboard Guide](development/guides/dashboard-implementation.md) - Agent dashboard usage

## 📋 Project Planning  
- [Project Plan](planning/PROJECT_PLAN.md) - Complete project blueprint and architecture
- [Planning Overview](planning/PLANNING.md) - Technical specifications and user personas
- [Development Roadmap](planning/ROADMAP.md) - 10-week implementation timeline
- [Task History](planning/TASKS.md) - Completed project tasks and milestones

## 🗄️ Database & Backend
### Setup & Configuration
- [Database Setup](database/setup/DATABASE_SETUP.md) - User creation and seed data
- [Database Status](database/setup/DATABASE_STATUS.md) - Current configuration status  
- [Supabase Backend](database/setup/supabase-backend.md) - Complete backend infrastructure guide

### Fixes & Patches
- [Message Delivery Fixes](database/fixes/PHASE_6_MESSAGE_DELIVERY_FIXES.md) - Phase 6 database fixes for message delivery

### Troubleshooting
- [Realtime Fix Summary](troubleshooting/REALTIME_FIX_SUMMARY.md) - WebSocket channel subscription fixes
- [WebSocket Stability Guide](troubleshooting/WEBSOCKET_STABILITY_GUIDE.md) - Connection stability troubleshooting
- [Widget Connection Fixes](troubleshooting/WIDGET_CONNECTION_FIXES.md) - Widget connectivity issue resolution

## ⚙️ Development
### Setup & Configuration
- [Supabase MCP Server](development/setup/SUPABASE_MCP.md) - Database integration for Claude

### Implementation Guides  
- [Dashboard Implementation](development/guides/dashboard-implementation.md) - React dashboard architecture

### Testing
- [Testing Infrastructure](development/testing/TESTING.md) - Unit, E2E, and performance testing
- [Test Suite Implementation](development/testing/PHASE_8_TEST_SUITE_IMPLEMENTATION.md) - Phase 8 comprehensive test implementation
- [Bundle Size Testing](testing/BUNDLE_SIZE_TESTING.md) - Widget size validation
- [Registration Testing](testing/registration-testing.md) - User registration test scenarios

## 🚀 Deployment & Production
### Deployment Guides
- [Deployment Guide](deployment/guides/DEPLOYMENT.md) - CI/CD, staging, and production deployment

### Security & Configuration
- [Secrets Management](deployment/checklists/SECRETS_MANAGEMENT.md) - API keys and environment configuration

## 🏗️ Architecture
### Decisions & Documentation
- [Widget-Dashboard Communication Plan](architecture/decisions/WIDGET_DASHBOARD_COMMUNICATION_PLAN.md) - Real-time communication architecture
- [Registration System](architecture/decisions/registration-system.md) - User registration system design

## 📡 API Documentation
### API Reference
- [Visitor API](api/reference/VISITOR_API.md) - Public visitor API endpoints
- [Chat API](api/reference/chat-api.md) - Chat system API reference

## 📊 Analysis & Reports
- [Integration Status](analysis/reports/INTEGRATION_STATUS.md) - Current system integration status

## 🔧 Features
- [Visitor Registration](features/VISITOR_REGISTRATION.md) - User registration system overview
- [Visitor Registration Admin](features/visitor-registration-admin.md) - Admin interface for registration

## 🔗 Integration
- [Registration Integration](integration/REGISTRATION_INTEGRATION.md) - Registration system integration guide
- [Dashboard Integration](integration/dashboard-integration.md) - Agent dashboard integration
- [Widget Integration](integration/widget-integration.md) - Chat widget integration

## 🔐 Security
- [Visitor Data Security](security/VISITOR_DATA_SECURITY.md) - User data protection and privacy

---

## Navigation Tips

### For New Developers
1. Start with [Planning Overview](planning/PLANNING.md) to understand the project
2. Follow [Database Setup](database/setup/DATABASE_SETUP.md) for initial configuration
3. Read [Development Setup](development/setup/SUPABASE_MCP.md) for local environment
4. Review [Testing Infrastructure](development/testing/TESTING.md) before contributing

### For Specific Tasks
- **Backend Work**: See [Database & Backend](#-database--backend) section
- **Frontend Development**: Check [Dashboard Implementation](development/guides/dashboard-implementation.md)
- **Deployment**: Refer to [Deployment Guide](deployment/guides/DEPLOYMENT.md)
- **Security**: Review [Secrets Management](deployment/checklists/SECRETS_MANAGEMENT.md)

### Documentation Conventions
- 📋 Planning documents contain project context and roadmaps
- 🗄️ Database documents cover schema, setup, and migrations
- ⚙️ Development guides include implementation details and patterns
- 🚀 Deployment documents handle production and CI/CD
- 🏗️ Architecture documents describe system design decisions