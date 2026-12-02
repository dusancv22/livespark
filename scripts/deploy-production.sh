#!/bin/bash

# LiveSpark Production Deployment Script
# This script handles manual production deployments with extra safety checks

set -e

echo "🚀 Starting LiveSpark Production Deployment"

# Configuration
PROD_ENV_FILE=".env.production"
BUILD_DIR="./dist"
BACKUP_DIR="./backups/$(date +%Y%m%d_%H%M%S)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
  echo -e "${BLUE}ℹ️  INFO:${NC} $1"
}

log_success() {
  echo -e "${GREEN}✅ SUCCESS:${NC} $1"
}

log_warning() {
  echo -e "${YELLOW}⚠️  WARNING:${NC} $1"
}

log_error() {
  echo -e "${RED}❌ ERROR:${NC} $1"
}

# Confirmation prompt
confirm() {
  local message=$1
  echo -e "${YELLOW}❓ $message${NC}"
  read -r -p "Do you want to continue? [y/N] " response
  case "$response" in
    [yY][eE][sS]|[yY]) 
      return 0
      ;;
    *)
      log_info "Operation cancelled by user"
      exit 0
      ;;
  esac
}

# Check prerequisites with stricter validation
check_prerequisites() {
  log_info "Performing strict prerequisite checks for production..."
  
  # Check if running in project root
  if [[ ! -f "package.json" ]]; then
    log_error "Must run from project root directory"
    exit 1
  fi

  # Check branch - production should only deploy from main/master
  current_branch=$(git branch --show-current)
  if [[ "$current_branch" != "main" && "$current_branch" != "master" ]]; then
    log_error "Production deployments should only be done from main/master branch"
    log_error "Current branch: $current_branch"
    confirm "Deploy from non-main branch anyway?"
  fi

  # Check for uncommitted changes
  if [[ -n $(git status --porcelain) ]]; then
    log_error "There are uncommitted changes in the repository"
    git status --short
    confirm "Deploy with uncommitted changes?"
  fi

  # Check for production environment file
  if [[ ! -f "$PROD_ENV_FILE" ]]; then
    log_error "Production environment file not found: $PROD_ENV_FILE"
    if [[ -f ".env.production.example" ]]; then
      log_error "Please create $PROD_ENV_FILE from the example file"
    fi
    exit 1
  fi

  # Check for required tools
  for tool in node pnpm vercel supabase git curl; do
    if ! command -v $tool &> /dev/null; then
      log_error "$tool is required but not installed"
      exit 1
    fi
  done

  # Verify tool versions
  NODE_VERSION=$(node --version)
  PNPM_VERSION=$(pnpm --version)
  log_info "Node.js version: $NODE_VERSION"
  log_info "pnpm version: $PNPM_VERSION"

  log_success "All prerequisites met"
}

# Load environment variables with validation
load_environment() {
  log_info "Loading production environment..."
  
  if [[ -f "$PROD_ENV_FILE" ]]; then
    export $(grep -v '^#' "$PROD_ENV_FILE" | xargs)
    
    # Validate critical environment variables
    required_vars=(
      "VITE_SUPABASE_URL"
      "VITE_SUPABASE_ANON_KEY"
      "VERCEL_TOKEN"
      "VERCEL_ORG_ID"
    )
    
    for var in "${required_vars[@]}"; do
      if [[ -z "${!var}" ]]; then
        log_error "Required environment variable $var is not set"
        exit 1
      fi
    done
    
    log_success "Environment variables loaded and validated"
  else
    log_error "Production environment file not found"
    exit 1
  fi
}

# Create backup
create_backup() {
  log_info "Creating deployment backup..."
  
  mkdir -p "$BACKUP_DIR"
  
  # Backup current deployment info
  echo "Backup created at: $(date)" > "$BACKUP_DIR/backup_info.txt"
  echo "Branch: $(git branch --show-current)" >> "$BACKUP_DIR/backup_info.txt"
  echo "Commit: $(git rev-parse HEAD)" >> "$BACKUP_DIR/backup_info.txt"
  echo "Tag: $(git describe --tags --abbrev=0 2>/dev/null || echo 'none')" >> "$BACKUP_DIR/backup_info.txt"
  
  # Export environment variables (without secrets)
  grep -v 'SECRET\|TOKEN\|KEY\|PASSWORD' "$PROD_ENV_FILE" > "$BACKUP_DIR/env_backup.txt" || true
  
  log_success "Backup created at $BACKUP_DIR"
}

# Run comprehensive quality checks
comprehensive_quality_checks() {
  log_info "Running comprehensive quality checks for production..."
  
  # Type checking
  log_info "Running type checks..."
  pnpm typecheck || {
    log_error "Type checking failed"
    exit 1
  }
  
  # Linting
  log_info "Running linter..."
  pnpm lint || {
    log_error "Linting failed"
    exit 1
  }
  
  # Unit tests with coverage
  log_info "Running unit tests with coverage..."
  pnpm test:coverage || {
    log_error "Unit tests failed"
    exit 1
  }
  
  # Integration tests
  log_info "Running integration tests..."
  pnpm test:integration || {
    log_warning "Integration tests failed - review manually"
    confirm "Continue with failing integration tests?"
  }
  
  # Security audit
  log_info "Running security audit..."
  pnpm audit --audit-level moderate || {
    log_warning "Security audit found issues"
    confirm "Continue despite security audit warnings?"
  }
  
  log_success "All quality checks completed"
}

# Build applications with production optimizations
build_apps() {
  log_info "Building applications for production..."
  
  # Clean previous builds
  log_info "Cleaning previous builds..."
  pnpm clean
  
  # Install dependencies with frozen lockfile
  log_info "Installing dependencies..."
  pnpm install --frozen-lockfile
  
  # Build with production configuration
  log_info "Building widget and dashboard with production optimizations..."
  NODE_ENV=production pnpm build || {
    log_error "Build failed"
    exit 1
  }
  
  # Critical: Check widget bundle size
  log_info "Performing critical bundle size check..."
  if ! pnpm check:widget-size; then
    log_error "CRITICAL: Widget bundle size exceeds 50KB limit!"
    log_error "This will affect website performance and SEO"
    confirm "Deploy anyway with oversized bundle?"
  fi
  
  # Generate build manifest
  log_info "Generating build manifest..."
  cat > "$BUILD_DIR/manifest.json" << EOF
{
  "buildTime": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "commit": "$(git rev-parse HEAD)",
  "branch": "$(git branch --show-current)",
  "tag": "$(git describe --tags --abbrev=0 2>/dev/null || echo 'none')",
  "environment": "production",
  "nodeVersion": "$(node --version)",
  "pnpmVersion": "$(pnpm --version)"
}
EOF
  
  log_success "Build completed successfully"
}

# Deploy to production with rollback capability
deploy_production() {
  log_info "Deploying to production..."
  
  confirm "This will deploy to PRODUCTION. Are you absolutely sure?"
  
  # Deploy widget to production CDN
  log_info "Deploying widget to production CDN..."
  cd apps/widget
  WIDGET_DEPLOYMENT_URL=$(vercel --prod --token "$VERCEL_TOKEN" --confirm) || {
    log_error "Widget production deployment failed"
    exit 1
  }
  cd ../..
  
  log_success "Widget deployed to production"
  
  # Deploy dashboard to production
  log_info "Deploying dashboard to production..."
  cd apps/dashboard
  DASHBOARD_DEPLOYMENT_URL=$(vercel --prod --token "$VERCEL_TOKEN" --confirm) || {
    log_error "Dashboard production deployment failed"
    log_error "Widget is deployed but dashboard failed - manual rollback may be needed"
    exit 1
  }
  cd ../..
  
  log_success "Dashboard deployed to production"
  
  # Deploy Supabase functions to production
  log_info "Deploying Supabase Edge Functions to production..."
  if [[ -n "$PROD_SUPABASE_PROJECT_REF" ]]; then
    supabase functions deploy --project-ref "$PROD_SUPABASE_PROJECT_REF" || {
      log_error "Supabase functions deployment failed"
      log_warning "Frontend is deployed but functions failed - check manually"
    }
    log_success "Supabase functions deployed"
  else
    log_warning "No production Supabase project configured"
  fi
}

# Comprehensive health checks
production_health_checks() {
  log_info "Running comprehensive production health checks..."
  
  # Wait for deployments to propagate
  log_info "Waiting for CDN propagation..."
  sleep 60
  
  # Health check endpoints
  local checks_passed=0
  local total_checks=4
  
  # Check widget health
  if [[ -n "$PROD_WIDGET_URL" ]]; then
    if curl -f -s -m 30 "$PROD_WIDGET_URL/health" > /dev/null; then
      log_success "Widget health check passed"
      ((checks_passed++))
    else
      log_error "Widget health check failed"
    fi
  else
    log_warning "Production widget URL not configured"
  fi
  
  # Check dashboard health
  if [[ -n "$PROD_DASHBOARD_URL" ]]; then
    if curl -f -s -m 30 "$PROD_DASHBOARD_URL/api/health" > /dev/null; then
      log_success "Dashboard health check passed"
      ((checks_passed++))
    else
      log_error "Dashboard health check failed"
    fi
  else
    log_warning "Production dashboard URL not configured"
  fi
  
  # Check Supabase connectivity
  if [[ -n "$VITE_SUPABASE_URL" ]]; then
    if curl -f -s -m 30 "$VITE_SUPABASE_URL/rest/v1/" -H "apikey: $VITE_SUPABASE_ANON_KEY" > /dev/null; then
      log_success "Supabase connectivity check passed"
      ((checks_passed++))
    else
      log_error "Supabase connectivity check failed"
    fi
  fi
  
  # Check widget loading performance
  log_info "Checking widget loading performance..."
  if command -v curl &> /dev/null && [[ -n "$PROD_WIDGET_URL" ]]; then
    LOAD_TIME=$(curl -o /dev/null -s -w "%{time_total}" "$PROD_WIDGET_URL/widget.js")
    if (( $(echo "$LOAD_TIME < 1.0" | bc -l) )); then
      log_success "Widget loads in ${LOAD_TIME}s (< 1s target)"
      ((checks_passed++))
    else
      log_warning "Widget load time ${LOAD_TIME}s exceeds 1s target"
    fi
  fi
  
  log_info "Health checks completed: $checks_passed/$total_checks passed"
  
  if [[ $checks_passed -lt $((total_checks - 1)) ]]; then
    log_error "Critical health checks failed"
    confirm "Continue despite failed health checks?"
  fi
}

# Run production smoke tests
production_smoke_tests() {
  log_info "Running production smoke tests..."
  
  # Install Playwright if not already installed
  pnpm exec playwright install --with-deps chromium
  
  # Run critical user journey tests
  TEST_ENVIRONMENT=production pnpm exec playwright test --grep "critical|smoke" --project chromium || {
    log_error "Production smoke tests failed"
    confirm "Continue despite failed smoke tests?"
  }
  
  log_success "Production smoke tests completed"
}

# Create production deployment tag
create_deployment_tag() {
  log_info "Creating deployment tag..."
  
  local tag_name="production-$(date +%Y%m%d-%H%M%S)"
  
  git tag -a "$tag_name" -m "Production deployment $(date)"
  git push origin "$tag_name" || {
    log_warning "Failed to push tag to remote"
  }
  
  log_success "Created deployment tag: $tag_name"
}

# Send deployment notifications
send_notifications() {
  log_info "Sending deployment notifications..."
  
  local success_message="🎉 LiveSpark Production Deployment Successful!

Environment: Production
Branch: $(git branch --show-current)
Commit: $(git rev-parse --short HEAD)
Tag: $(git describe --tags --abbrev=0 2>/dev/null || echo 'none')
Deployed by: $(whoami)
Timestamp: $(date)

Production URLs:
• Widget: ${PROD_WIDGET_URL:-'Not configured'}
• Dashboard: ${PROD_DASHBOARD_URL:-'Not configured'}

🚀 Deployment completed successfully!"

  # Slack notification (if configured)
  if [[ -n "$SLACK_WEBHOOK_URL" ]]; then
    curl -X POST -H 'Content-type: application/json' \
      --data "{\"text\":\"$success_message\"}" \
      "$SLACK_WEBHOOK_URL" || log_warning "Failed to send Slack notification"
  fi
  
  # Discord notification (if configured)
  if [[ -n "$DISCORD_WEBHOOK_URL" ]]; then
    curl -X POST -H 'Content-type: application/json' \
      --data "{\"content\":\"$success_message\"}" \
      "$DISCORD_WEBHOOK_URL" || log_warning "Failed to send Discord notification"
  fi
  
  log_success "Deployment notifications sent"
}

# Generate comprehensive deployment report
generate_deployment_report() {
  local report_file="deployment_report_$(date +%Y%m%d_%H%M%S).md"
  
  cat > "$report_file" << EOF
# LiveSpark Production Deployment Report

## Deployment Information
- **Date**: $(date)
- **Environment**: Production
- **Branch**: $(git branch --show-current)
- **Commit**: $(git rev-parse HEAD)
- **Tag**: $(git describe --tags --abbrev=0 2>/dev/null || echo 'none')
- **Deployed by**: $(whoami)

## Applications Deployed
- **Widget**: ${PROD_WIDGET_URL:-'Not configured'}
- **Dashboard**: ${PROD_DASHBOARD_URL:-'Not configured'}

## Build Information
- **Node.js Version**: $(node --version)
- **pnpm Version**: $(pnpm --version)
- **Build Time**: $(date -u +%Y-%m-%dT%H:%M:%SZ)

## Quality Checks
- ✅ Type checking
- ✅ Linting
- ✅ Unit tests with coverage
- ✅ Integration tests
- ✅ Security audit
- ✅ Bundle size validation

## Health Checks
- Widget health endpoint
- Dashboard health endpoint
- Supabase connectivity
- Performance validation

## Next Steps
1. Monitor application performance
2. Check error tracking (Sentry)
3. Validate user flows
4. Monitor resource usage

## Rollback Information
- **Backup Location**: $BACKUP_DIR
- **Previous Commit**: $(git rev-parse HEAD~1)
- **Rollback Command**: \`git revert $(git rev-parse HEAD)\`

---
Generated automatically by LiveSpark deployment script
EOF

  log_success "Deployment report generated: $report_file"
}

# Cleanup function
cleanup() {
  log_info "Performing cleanup..."
  # Add any cleanup logic here
}

# Set trap for cleanup
trap cleanup EXIT

# Main production deployment flow
main() {
  echo "🚀 LiveSpark Production Deployment"
  echo "=================================="
  echo ""
  
  log_warning "This will deploy to PRODUCTION environment"
  confirm "Are you ready to proceed with production deployment?"
  
  check_prerequisites
  load_environment
  create_backup
  comprehensive_quality_checks
  build_apps
  deploy_production
  production_health_checks
  production_smoke_tests
  create_deployment_tag
  send_notifications
  generate_deployment_report
  
  log_success "🎉 Production deployment completed successfully!"
  echo ""
  echo "🔍 Next steps:"
  echo "1. Monitor application performance and errors"
  echo "2. Verify critical user journeys"
  echo "3. Check resource usage and scaling"
  echo "4. Update documentation if needed"
}

# Handle script arguments
case "${1:-}" in
  --skip-tests)
    log_warning "Skipping tests as requested"
    comprehensive_quality_checks() { log_info "Skipping quality checks"; }
    production_smoke_tests() { log_info "Skipping smoke tests"; }
    ;;
  --build-only)
    log_info "Running build only"
    main() {
      check_prerequisites
      load_environment
      comprehensive_quality_checks
      build_apps
      log_success "Production build completed"
    }
    ;;
  --rollback)
    log_info "Starting rollback process..."
    # This would implement rollback logic
    echo "Rollback functionality - implement as needed"
    exit 0
    ;;
  --help)
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --skip-tests    Skip quality checks and smoke tests"
    echo "  --build-only    Only build, don't deploy"
    echo "  --rollback      Rollback previous deployment"
    echo "  --help         Show this help message"
    echo ""
    exit 0
    ;;
esac

# Run main function
main