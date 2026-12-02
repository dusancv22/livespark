# LiveSpark Deployment Guide

This comprehensive guide covers all aspects of deploying LiveSpark, from development to production, including staging environments, rollback procedures, and monitoring setup.

## 📋 Table of Contents

- [Overview](#overview)
- [Prerequisites](#prerequisites)
- [Environment Configuration](#environment-configuration)
- [Automated Deployments (CI/CD)](#automated-deployments-cicd)
- [Manual Deployments](#manual-deployments)
- [Monitoring & Health Checks](#monitoring--health-checks)
- [Rollback Procedures](#rollback-procedures)
- [Troubleshooting](#troubleshooting)
- [Security Considerations](#security-considerations)

## Overview

LiveSpark uses a multi-stage deployment pipeline with the following environments:

- **Development**: Local development with Supabase local instance
- **Staging**: Testing environment that mirrors production
- **Production**: Live environment serving real users

### Architecture Components

1. **Widget**: Preact-based chat widget (<50KB) deployed to CDN
2. **Dashboard**: React-based agent interface deployed to Vercel
3. **Supabase**: Backend database and real-time infrastructure
4. **Edge Functions**: Serverless functions for business logic
5. **WordPress Plugin**: Integration package for WordPress sites

## Prerequisites

### Required Tools

```bash
# Node.js (v18+)
node --version

# pnpm (v8+)
npm install -g pnpm@latest

# Vercel CLI
npm install -g vercel

# Supabase CLI
npm install -g supabase

# Playwright (for E2E tests)
pnpm exec playwright install
```

### Required Accounts & Services

- **GitHub**: Repository and CI/CD workflows
- **Vercel**: Frontend hosting and CDN
- **Supabase**: Backend database and real-time services
- **Sentry**: Error tracking (optional but recommended)

## Environment Configuration

### 1. Staging Environment Setup

Copy the staging environment template:

```bash
cp .env.staging.example .env.staging
```

Configure your staging values:

```bash
# Required staging configuration
VITE_SUPABASE_URL=https://your-staging-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your_staging_anon_key
SUPABASE_SERVICE_KEY=your_staging_service_key
SUPABASE_PROJECT_REF=your-staging-ref
VERCEL_TOKEN=your_vercel_token
VERCEL_ORG_ID=your_vercel_org_id
VERCEL_WIDGET_STAGING_PROJECT_ID=your_widget_staging_project
VERCEL_DASHBOARD_STAGING_PROJECT_ID=your_dashboard_staging_project
```

### 2. Production Environment Setup

Copy the production environment template:

```bash
cp .env.production.example .env.production
```

Configure your production values with extra security:

```bash
# Required production configuration
VITE_SUPABASE_URL=https://your-prod-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your_prod_anon_key
SUPABASE_SERVICE_KEY=your_prod_service_key
SUPABASE_PROJECT_REF=your-prod-ref
VERCEL_TOKEN=your_vercel_token
VERCEL_ORG_ID=your_vercel_org_id
VERCEL_WIDGET_PROJECT_ID=your_widget_prod_project
VERCEL_DASHBOARD_PROJECT_ID=your_dashboard_prod_project
```

### 3. GitHub Secrets Configuration

Add these secrets to your GitHub repository:

```bash
# Supabase
PROD_SUPABASE_URL
PROD_SUPABASE_ANON_KEY
STAGING_SUPABASE_URL
STAGING_SUPABASE_ANON_KEY
SUPABASE_ACCESS_TOKEN
SUPABASE_PROJECT_REF
STAGING_SUPABASE_PROJECT_REF

# Vercel
VERCEL_TOKEN
VERCEL_ORG_ID
VERCEL_WIDGET_PROJECT_ID
VERCEL_DASHBOARD_PROJECT_ID
VERCEL_WIDGET_STAGING_PROJECT_ID
VERCEL_DASHBOARD_STAGING_PROJECT_ID

# Monitoring
SENTRY_DSN
SLACK_WEBHOOK_URL
DISCORD_WEBHOOK_URL

# Optional
CODECOV_TOKEN
LHCI_GITHUB_APP_TOKEN
```

## Automated Deployments (CI/CD)

### GitHub Actions Workflows

LiveSpark includes three main workflows:

#### 1. Staging Deployment (`.github/workflows/staging.yml`)

**Triggers**:
- Push to `develop` or `staging` branches
- Pull requests to `main`/`master`
- Manual dispatch

**Process**:
1. Quality checks (linting, type checking, tests)
2. Bundle size validation (<50KB for widget)
3. Build applications for staging
4. Deploy to Vercel staging environments
5. Deploy Supabase functions
6. Run smoke tests
7. Lighthouse performance testing
8. Post PR comments with deployment URLs

#### 2. Production Deployment (`.github/workflows/deploy.yml`)

**Triggers**:
- Push to `main`/`master` branch
- Manual dispatch

**Process**:
1. Security scanning
2. Comprehensive quality checks
3. Bundle size validation (critical)
4. End-to-end testing
5. Lighthouse performance testing
6. Build production artifacts
7. Deploy to production environments
8. Health checks and monitoring
9. Rollback on failure

#### 3. Automated Releases (`.github/workflows/release.yml`)

**Triggers**:
- Push to `main`/`master` with conventional commits
- Manual dispatch with version type

**Process**:
1. Determine release version from commits
2. Generate changelog
3. Build release artifacts
4. Run comprehensive test suite
5. Create GitHub release
6. Deploy to CDN with versioning
7. Publish NPM packages
8. WordPress.org release (if configured)

### Deployment Flow Diagram

```
Feature Branch
      ↓
   Pull Request
      ↓ (triggers staging deployment)
   Staging Tests
      ↓
   Code Review
      ↓
   Merge to Main
      ↓ (triggers production deployment)
  Production Deploy
      ↓
  Health Checks
      ↓
  Success/Rollback
      ↓ (on success with conventional commits)
  Automated Release
```

## Manual Deployments

### Quick Start

For staging deployment:
```bash
# Make script executable
chmod +x scripts/deploy-staging.sh

# Deploy to staging
./scripts/deploy-staging.sh
```

For production deployment:
```bash
# Make script executable
chmod +x scripts/deploy-production.sh

# Deploy to production (with safety checks)
./scripts/deploy-production.sh
```

### Staging Deployment Script

The staging deployment script provides:

- Prerequisite validation
- Quality checks (linting, tests, type checking)
- Bundle size verification
- Vercel deployments
- Supabase function deployment
- Health checks
- Smoke tests
- Deployment summary

**Options**:
```bash
./scripts/deploy-staging.sh --skip-tests    # Skip quality/smoke tests
./scripts/deploy-staging.sh --build-only    # Only build, don't deploy
./scripts/deploy-staging.sh --help         # Show help
```

### Production Deployment Script

The production deployment script includes additional safety measures:

- Branch validation (should be main/master)
- Uncommitted changes detection
- Comprehensive quality checks
- Security audits
- Bundle size critical validation
- Deployment confirmation prompts
- Backup creation
- Health checks with retry logic
- Performance validation
- Deployment tagging
- Notification sending

**Options**:
```bash
./scripts/deploy-production.sh --skip-tests  # Skip tests (not recommended)
./scripts/deploy-production.sh --build-only  # Only build
./scripts/deploy-production.sh --rollback    # Rollback deployment
./scripts/deploy-production.sh --help       # Show help
```

## Monitoring & Health Checks

### Health Check Endpoints

Both applications expose health check endpoints:

**Widget Health Check**:
```
GET https://your-widget-cdn.com/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00Z",
  "service": "livespark-widget",
  "version": "1.0.0",
  "environment": "production",
  "uptime": 86400,
  "checks": {
    "cdn": "healthy",
    "cors": "enabled",
    "cache": "optimized"
  }
}
```

**Dashboard Health Check**:
```
GET https://your-dashboard.com/api/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00Z",
  "service": "livespark-dashboard",
  "version": "1.0.0",
  "environment": "production",
  "uptime": 86400,
  "checks": {
    "database": "healthy",
    "auth": "healthy",
    "realtime": "healthy",
    "storage": "healthy"
  },
  "dependencies": {
    "supabase": {
      "url": "configured",
      "status": "healthy"
    }
  }
}
```

### Monitoring Setup

#### 1. Uptime Monitoring

Set up uptime monitoring for:
- Widget CDN health endpoint
- Dashboard health endpoint
- Supabase API endpoint

**Recommended Tools**:
- UptimeRobot (free tier available)
- Pingdom
- StatusCake

#### 2. Error Tracking

Configure Sentry for error tracking:

```bash
# Add to environment configuration
VITE_SENTRY_DSN=https://your-dsn@sentry.io/project-id
```

#### 3. Performance Monitoring

**Core Web Vitals Tracking**:
```bash
# Add to widget and dashboard
VITE_GA_TRACKING_ID=G-XXXXXXXXXX
```

**Lighthouse CI**:
The deployment pipeline includes automated Lighthouse testing for:
- Performance scores
- Bundle size validation
- Accessibility compliance

#### 4. Real-time Monitoring Dashboard

Create a monitoring dashboard with:
- Health check status
- Response times
- Error rates
- Bundle sizes
- User analytics

## Rollback Procedures

### Automatic Rollback

The production deployment workflow automatically triggers rollback if:
- Health checks fail
- Smoke tests fail
- Critical errors occur

### Manual Rollback

#### 1. Vercel Rollback

```bash
# List deployments
vercel ls --token $VERCEL_TOKEN

# Rollback to specific deployment
vercel rollback [deployment-url] --token $VERCEL_TOKEN
```

#### 2. Git-based Rollback

```bash
# Revert to previous commit
git revert HEAD
git push origin main

# This will trigger automatic redeployment
```

#### 3. Supabase Function Rollback

```bash
# Redeploy previous version of functions
git checkout [previous-commit]
supabase functions deploy --project-ref $SUPABASE_PROJECT_REF
git checkout main
```

#### 4. Emergency Rollback Script

```bash
# Quick rollback (if available)
./scripts/deploy-production.sh --rollback
```

### Rollback Testing

Regularly test rollback procedures in staging:

```bash
# 1. Deploy to staging
./scripts/deploy-staging.sh

# 2. Test rollback procedures
vercel rollback [staging-deployment] --token $VERCEL_TOKEN

# 3. Verify rollback worked
curl -f https://staging-widget.com/health
```

## Troubleshooting

### Common Issues

#### 1. Bundle Size Exceeds 50KB

**Problem**: Widget bundle size check fails

**Solutions**:
```bash
# Analyze bundle
pnpm run analyze:widget

# Check for accidental React imports
grep -r "from 'react'" apps/widget/src/

# Remove unused dependencies
pnpm remove [unused-package]
```

#### 2. Supabase Connection Issues

**Problem**: Cannot connect to Supabase

**Solutions**:
```bash
# Test connection
curl -I $VITE_SUPABASE_URL

# Verify credentials
supabase projects list

# Check RLS policies
supabase db inspect
```

#### 3. Vercel Deployment Failures

**Problem**: Deployment fails or times out

**Solutions**:
```bash
# Check deployment logs
vercel logs [deployment-url]

# Verify environment variables
vercel env ls

# Clear build cache
vercel --prod --force
```

#### 4. Health Check Failures

**Problem**: Health checks return errors

**Diagnostic Steps**:
```bash
# Check endpoint directly
curl -v https://your-app.com/health

# Check network connectivity
ping your-app.com

# Verify SSL certificates
openssl s_client -connect your-app.com:443
```

### Debug Mode

Enable debug mode for troubleshooting:

```bash
# Staging environment
DEBUG=true VITE_DEBUG=true pnpm dev

# Check debug logs
DEBUG_SUPABASE=true DEBUG_WEBSOCKETS=true pnpm dev
```

### Support Resources

- **GitHub Issues**: Report bugs and feature requests
- **Documentation**: https://docs.livespark.app
- **Community**: Discord/Slack channels
- **Support Email**: support@livespark.app

## Security Considerations

### Environment Variables

- **Never commit** `.env.production` or `.env.staging` files
- Use GitHub Secrets for CI/CD variables
- Rotate secrets regularly
- Use different keys for staging and production

### Access Control

- Limit production deployment access
- Use branch protection rules
- Require code reviews for production changes
- Enable 2FA for all service accounts

### Security Scanning

The deployment pipeline includes:
- Trivy vulnerability scanning
- npm audit checks
- Dependency scanning
- SARIF security reporting

### Best Practices

1. **Principle of Least Privilege**: Grant minimum necessary permissions
2. **Regular Updates**: Keep dependencies updated
3. **Secret Rotation**: Rotate API keys and tokens regularly
4. **Monitoring**: Watch for unusual activity
5. **Backup**: Regular backups of critical data

## Performance Optimization

### Bundle Optimization

```bash
# Analyze bundle size
pnpm run analyze:widget
pnpm run analyze:dashboard

# Monitor bundle size trends
pnpm run test:bundle-size
```

### CDN Configuration

- Enable gzip/brotli compression
- Set appropriate cache headers
- Use CDN regions closest to users
- Monitor CDN performance metrics

### Database Optimization

- Monitor slow queries
- Optimize database indexes
- Use connection pooling
- Regular database maintenance

## Compliance & Monitoring

### GDPR Compliance

```bash
# Enable GDPR features
GDPR_ENABLED=true
COOKIE_CONSENT_REQUIRED=true
DATA_RETENTION_DAYS=365
```

### Monitoring Checklist

- [ ] Uptime monitoring configured
- [ ] Error tracking setup (Sentry)
- [ ] Performance monitoring active
- [ ] Security scanning enabled
- [ ] Backup procedures tested
- [ ] Rollback procedures documented
- [ ] Incident response plan ready

### Regular Maintenance

**Weekly**:
- Review error logs
- Check performance metrics
- Verify health checks

**Monthly**:
- Update dependencies
- Security audit
- Performance review
- Backup testing

**Quarterly**:
- Full security review
- Disaster recovery testing
- Documentation updates
- Team training

---

## Quick Reference

### Deployment Commands

```bash
# Staging deployment
./scripts/deploy-staging.sh

# Production deployment
./scripts/deploy-production.sh

# Build only
pnpm build

# Run all tests
pnpm test:coverage && pnpm test:e2e

# Check bundle size
pnpm test:bundle-size

# Health checks
curl https://widget.livespark.app/health
curl https://dashboard.livespark.app/api/health
```

### Environment URLs

| Environment | Widget | Dashboard | Supabase |
|-------------|--------|-----------|----------|
| Development | http://localhost:5173 | http://localhost:5174 | http://localhost:54321 |
| Staging | https://staging-widget.livespark.app | https://staging-dashboard.livespark.app | https://staging-ref.supabase.co |
| Production | https://widget.livespark.app | https://dashboard.livespark.app | https://prod-ref.supabase.co |

### Support Contacts

- **Technical Issues**: Create GitHub issue
- **Security Concerns**: security@livespark.app
- **General Support**: support@livespark.app
- **Emergency**: Use Slack/Discord alerts

Remember: Always test in staging before deploying to production! 🚀