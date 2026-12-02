# Secrets Management Guide

This guide covers how to securely manage secrets, API keys, and sensitive configuration for LiveSpark deployments.

## 📋 Overview

LiveSpark requires multiple API keys and secrets for:
- Supabase database and auth
- Vercel deployments
- Third-party integrations (Stripe, SendGrid, etc.)
- Monitoring services (Sentry, etc.)
- Webhook endpoints

## 🔐 GitHub Secrets Configuration

### Required Secrets for CI/CD

Add these secrets to your GitHub repository settings (`Settings > Secrets and variables > Actions`):

#### Supabase Secrets
```bash
# Production Supabase
PROD_SUPABASE_URL=https://your-prod-ref.supabase.co
PROD_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9... # Keep secret!
SUPABASE_ACCESS_TOKEN=sbp_your_access_token_here
SUPABASE_PROJECT_REF=your-prod-project-ref

# Staging Supabase  
STAGING_SUPABASE_URL=https://your-staging-ref.supabase.co
STAGING_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
STAGING_SUPABASE_PROJECT_REF=your-staging-project-ref
```

#### Vercel Secrets
```bash
VERCEL_TOKEN=your_vercel_token_here
VERCEL_ORG_ID=team_xxxxxxxxxx
VERCEL_WIDGET_PROJECT_ID=prj_widget_production_id
VERCEL_DASHBOARD_PROJECT_ID=prj_dashboard_production_id
VERCEL_WIDGET_STAGING_PROJECT_ID=prj_widget_staging_id
VERCEL_DASHBOARD_STAGING_PROJECT_ID=prj_dashboard_staging_id
```

#### Monitoring & Error Tracking
```bash
SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
CODECOV_TOKEN=your_codecov_token
LHCI_GITHUB_APP_TOKEN=your_lighthouse_token
```

#### Notification Webhooks
```bash
SLACK_WEBHOOK_URL=<your-slack-webhook-url>
DISCORD_WEBHOOK_URL=<your-discord-webhook-url>
```

#### Payment Processing (if applicable)
```bash
STRIPE_PUBLISHABLE_KEY=pk_live_your_stripe_key
STRIPE_SECRET_KEY=sk_live_your_stripe_secret
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret
```

#### Email Services
```bash
SENDGRID_API_KEY=SG.your_sendgrid_api_key
SMTP_PASSWORD=your_smtp_password
```

#### WordPress.org (if publishing plugin)
```bash
WORDPRESS_ORG_USERNAME=your_wp_org_username
WORDPRESS_ORG_PASSWORD=your_wp_org_password
```

## 🏠 Local Environment Setup

### Development Environment

Create `.env.local` for development:
```bash
# Copy example file
cp .env.example .env.local

# Configure for local Supabase
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=your_local_anon_key
SUPABASE_SERVICE_KEY=your_local_service_key
```

### Staging Environment

Create `.env.staging` for staging deployments:
```bash
cp .env.staging.example .env.staging
# Fill in staging-specific values
```

### Production Environment

Create `.env.production` for production deployments:
```bash
cp .env.production.example .env.production
# Fill in production values - NEVER commit this file!
```

## 🛡️ Security Best Practices

### 1. Secret Rotation Schedule

| Secret Type | Rotation Frequency | Notes |
|-------------|-------------------|-------|
| Supabase Service Key | Every 90 days | Critical - has full database access |
| Vercel Token | Every 180 days | Personal access token |
| Stripe Keys | Every 365 days | Payment processing |
| API Keys | Every 90 days | Third-party services |
| Webhook Secrets | Every 180 days | Used for signature verification |

### 2. Access Control

- **Principle of Least Privilege**: Grant minimum necessary permissions
- **Separate Environments**: Different keys for staging/production
- **Team Access**: Limit who can access production secrets
- **Service Accounts**: Use dedicated accounts for CI/CD

### 3. Secret Storage

✅ **DO**:
- Store in GitHub Secrets for CI/CD
- Use environment variables
- Encrypt secrets at rest
- Use secret management services (AWS Secrets Manager, etc.)
- Regular rotation

❌ **DON'T**:
- Commit secrets to git (even private repos)
- Share secrets in chat/email
- Store in plain text files
- Use same secrets across environments
- Leave default/weak secrets

## 🔧 Environment Variable Management

### Loading Priority

Environment variables are loaded in this order (later overrides earlier):

1. System environment variables
2. `.env.local` (local development)
3. `.env.staging` (staging deployment)
4. `.env.production` (production deployment)
5. GitHub Secrets (CI/CD)
6. Vercel Environment Variables (runtime)

### Variable Naming Convention

```bash
# Prefix with VITE_ for frontend access
VITE_SUPABASE_URL=...
VITE_ENVIRONMENT=production

# Server-side only (no VITE_ prefix)
SUPABASE_SERVICE_KEY=...
WEBHOOK_SECRET=...

# Environment-specific suffixes
PROD_SUPABASE_URL=...
STAGING_SUPABASE_URL=...
DEV_SUPABASE_URL=...
```

### Validation

Always validate required environment variables:

```javascript
// In your application startup
const requiredEnvVars = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'VITE_ENVIRONMENT'
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}
```

## 🔑 Secret Generation

### Supabase Secrets

1. **Project Creation**:
   ```bash
   # Create new Supabase project
   supabase projects create your-project-name
   
   # Get project details
   supabase projects list
   ```

2. **API Keys**:
   - Go to Supabase Dashboard > Settings > API
   - Copy `anon` key (safe for frontend)
   - Copy `service_role` key (server-side only!)

### Vercel Tokens

1. Go to Vercel Dashboard > Settings > Tokens
2. Create new token with appropriate scope
3. Copy token immediately (shown only once)

### Webhook Secrets

Generate secure webhook secrets:
```bash
# Generate random secret
openssl rand -hex 32

# Or use Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 📱 Monitoring & Alerts

### Secret Exposure Detection

Set up monitoring for potential secret exposure:

1. **GitHub Secret Scanning**: Automatically enabled for public repos
2. **GitGuardian**: Monitor for secrets in commits
3. **Sentry**: Monitor for secrets in error logs
4. **Custom Alerts**: Set up alerts for suspicious API usage

### Usage Monitoring

Monitor API key usage:
- Supabase: Check usage in dashboard
- Vercel: Monitor deployment frequency
- Stripe: Check API call volumes
- Third-party services: Review usage reports

## 🚨 Incident Response

### If Secrets Are Compromised

1. **Immediate Actions**:
   ```bash
   # Rotate the compromised secret immediately
   # Revoke old API keys
   # Update all environments with new secrets
   ```

2. **Assessment**:
   - Determine scope of exposure
   - Check access logs for unauthorized usage
   - Identify affected systems

3. **Recovery**:
   - Deploy new secrets to all environments
   - Test all systems with new secrets
   - Monitor for any issues

4. **Prevention**:
   - Review how exposure occurred
   - Implement additional safeguards
   - Update team processes

### Emergency Contacts

| Service | Support Contact | Urgency Level |
|---------|----------------|---------------|
| Supabase | support@supabase.io | High |
| Vercel | support@vercel.com | Medium |
| Stripe | support@stripe.com | Critical |
| GitHub | support@github.com | High |

## 🔄 Automation Scripts

### Secret Rotation Script

```bash
#!/bin/bash
# scripts/rotate-secrets.sh

echo "🔄 Starting secret rotation process..."

# Function to update GitHub secret
update_github_secret() {
  local secret_name=$1
  local secret_value=$2
  
  gh secret set $secret_name --body "$secret_value"
  echo "✅ Updated GitHub secret: $secret_name"
}

# Rotate Supabase service key
rotate_supabase_key() {
  echo "🔑 Rotating Supabase service key..."
  # This would call Supabase API to rotate key
  # Implementation depends on Supabase API availability
}

# Rotate Vercel token
rotate_vercel_token() {
  echo "🔑 Rotating Vercel token..."
  # Generate new token via Vercel API
  # Update GitHub secrets
}

# Add more rotation functions as needed...
```

### Secret Validation Script

```bash
#!/bin/bash
# scripts/validate-secrets.sh

echo "🔍 Validating secrets..."

# Test Supabase connection
test_supabase() {
  if curl -f -s "$VITE_SUPABASE_URL/rest/v1/" \
    -H "apikey: $VITE_SUPABASE_ANON_KEY" > /dev/null; then
    echo "✅ Supabase connection successful"
  else
    echo "❌ Supabase connection failed"
    return 1
  fi
}

# Test Vercel API
test_vercel() {
  if curl -f -s "https://api.vercel.com/v2/user" \
    -H "Authorization: Bearer $VERCEL_TOKEN" > /dev/null; then
    echo "✅ Vercel API connection successful"
  else
    echo "❌ Vercel API connection failed"
    return 1
  fi
}

# Run all tests
test_supabase
test_vercel
# Add more tests...
```

## 📚 Additional Resources

### Documentation Links
- [GitHub Secrets Documentation](https://docs.github.com/en/actions/security-guides/encrypted-secrets)
- [Supabase API Keys](https://supabase.com/docs/guides/api/api-keys)
- [Vercel Environment Variables](https://vercel.com/docs/concepts/projects/environment-variables)

### Security Tools
- [GitGuardian](https://gitguardian.com/) - Secret detection
- [TruffleHog](https://github.com/trufflesecurity/trufflehog) - Secret scanning
- [detect-secrets](https://github.com/Yelp/detect-secrets) - Pre-commit hook

### Best Practices
- [OWASP Secrets Management](https://owasp.org/www-project-secrets-management/)
- [12-Factor App Config](https://12factor.net/config)
- [CIS Security Controls](https://www.cisecurity.org/controls/)

## 📋 Checklist

### Initial Setup
- [ ] Created separate staging and production environments
- [ ] Generated unique secrets for each environment
- [ ] Configured GitHub repository secrets
- [ ] Set up local development environment
- [ ] Validated all secrets work correctly
- [ ] Documented secret rotation schedule

### Regular Maintenance
- [ ] Monthly secret usage review
- [ ] Quarterly secret rotation
- [ ] Annual security audit
- [ ] Team access review
- [ ] Incident response plan testing

### Before Deployment
- [ ] All required secrets configured
- [ ] Secrets validated in staging
- [ ] No secrets in source code
- [ ] Environment-specific secrets verified
- [ ] Backup/rollback plan ready

Remember: **Security is everyone's responsibility!** 🔐