#!/bin/bash

# LiveSpark Staging Deployment Script
# This script handles manual staging deployments

set -e

echo "🚀 Starting LiveSpark Staging Deployment"

# Configuration
STAGING_ENV_FILE=".env.staging"
BUILD_DIR="./dist"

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

# Check prerequisites
check_prerequisites() {
  log_info "Checking prerequisites..."
  
  # Check if running in project root
  if [[ ! -f "package.json" ]]; then
    log_error "Must run from project root directory"
    exit 1
  fi

  # Check for staging environment file
  if [[ ! -f "$STAGING_ENV_FILE" ]]; then
    log_warning "Staging environment file not found. Creating from example..."
    if [[ -f ".env.staging.example" ]]; then
      cp .env.staging.example "$STAGING_ENV_FILE"
      log_warning "Please configure $STAGING_ENV_FILE with your staging values"
      exit 1
    else
      log_error "No staging environment configuration found"
      exit 1
    fi
  fi

  # Check for required tools
  for tool in node pnpm vercel supabase; do
    if ! command -v $tool &> /dev/null; then
      log_error "$tool is required but not installed"
      exit 1
    fi
  done

  log_success "All prerequisites met"
}

# Load environment variables
load_environment() {
  log_info "Loading staging environment..."
  
  if [[ -f "$STAGING_ENV_FILE" ]]; then
    export $(grep -v '^#' "$STAGING_ENV_FILE" | xargs)
    log_success "Environment variables loaded"
  else
    log_error "Staging environment file not found"
    exit 1
  fi
}

# Run quality checks
quality_checks() {
  log_info "Running quality checks..."
  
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
  
  # Unit tests
  log_info "Running unit tests..."
  pnpm test || {
    log_error "Unit tests failed"
    exit 1
  }
  
  log_success "All quality checks passed"
}

# Build applications
build_apps() {
  log_info "Building applications for staging..."
  
  # Clean previous builds
  log_info "Cleaning previous builds..."
  pnpm clean
  
  # Install dependencies
  log_info "Installing dependencies..."
  pnpm install --frozen-lockfile
  
  # Build with staging configuration
  log_info "Building widget and dashboard..."
  NODE_ENV=staging pnpm build || {
    log_error "Build failed"
    exit 1
  }
  
  # Check widget bundle size
  log_info "Checking widget bundle size..."
  pnpm check:widget-size || {
    log_error "Widget bundle size check failed"
    exit 1
  }
  
  log_success "Build completed successfully"
}

# Deploy to Vercel staging
deploy_vercel() {
  log_info "Deploying to Vercel staging..."
  
  # Deploy widget
  log_info "Deploying widget to staging CDN..."
  cd apps/widget
  vercel --prod --token "$VERCEL_TOKEN" --confirm || {
    log_error "Widget deployment failed"
    exit 1
  }
  cd ../..
  
  # Deploy dashboard
  log_info "Deploying dashboard to staging..."
  cd apps/dashboard
  vercel --prod --token "$VERCEL_TOKEN" --confirm || {
    log_error "Dashboard deployment failed"
    exit 1
  }
  cd ../..
  
  log_success "Vercel deployments completed"
}

# Deploy Supabase functions
deploy_functions() {
  log_info "Deploying Supabase Edge Functions to staging..."
  
  if [[ -n "$STAGING_SUPABASE_PROJECT_REF" ]]; then
    supabase functions deploy --project-ref "$STAGING_SUPABASE_PROJECT_REF" || {
      log_error "Supabase functions deployment failed"
      exit 1
    }
    log_success "Supabase functions deployed"
  else
    log_warning "No staging Supabase project configured, skipping functions deployment"
  fi
}

# Health checks
health_checks() {
  log_info "Running health checks..."
  
  # Wait for deployments to be ready
  sleep 30
  
  # Check widget health
  if [[ -n "$STAGING_WIDGET_URL" ]]; then
    if curl -f -s "$STAGING_WIDGET_URL/health" > /dev/null; then
      log_success "Widget health check passed"
    else
      log_warning "Widget health check failed"
    fi
  fi
  
  # Check dashboard health
  if [[ -n "$STAGING_DASHBOARD_URL" ]]; then
    if curl -f -s "$STAGING_DASHBOARD_URL/api/health" > /dev/null; then
      log_success "Dashboard health check passed"
    else
      log_warning "Dashboard health check failed"
    fi
  fi
}

# Run smoke tests
smoke_tests() {
  log_info "Running smoke tests..."
  
  # Install Playwright if not already installed
  pnpm exec playwright install --with-deps chromium
  
  # Run smoke tests against staging
  TEST_ENVIRONMENT=staging pnpm exec playwright test --grep "smoke" --project chromium || {
    log_warning "Some smoke tests failed - check results manually"
  }
  
  log_success "Smoke tests completed"
}

# Generate deployment summary
deployment_summary() {
  log_info "Generating deployment summary..."
  
  echo ""
  echo "🎉 Staging Deployment Summary"
  echo "================================"
  echo ""
  echo "Environment: staging"
  echo "Branch: $(git branch --show-current)"
  echo "Commit: $(git rev-parse --short HEAD)"
  echo "Timestamp: $(date)"
  echo ""
  
  if [[ -n "$STAGING_WIDGET_URL" ]]; then
    echo "Widget URL: $STAGING_WIDGET_URL"
  fi
  
  if [[ -n "$STAGING_DASHBOARD_URL" ]]; then
    echo "Dashboard URL: $STAGING_DASHBOARD_URL"
  fi
  
  echo ""
  echo "Next Steps:"
  echo "1. Test your changes thoroughly"
  echo "2. Share staging URLs with team for review"
  echo "3. Merge to main branch when ready for production"
  echo ""
}

# Cleanup on exit
cleanup() {
  log_info "Cleaning up..."
  # Add any cleanup logic here
}

# Set trap for cleanup
trap cleanup EXIT

# Main deployment flow
main() {
  echo "🚀 LiveSpark Staging Deployment"
  echo "==============================="
  echo ""
  
  check_prerequisites
  load_environment
  quality_checks
  build_apps
  deploy_vercel
  deploy_functions
  health_checks
  smoke_tests
  deployment_summary
  
  log_success "🎉 Staging deployment completed successfully!"
}

# Handle script arguments
case "${1:-}" in
  --skip-tests)
    log_warning "Skipping tests as requested"
    quality_checks() { log_info "Skipping quality checks"; }
    smoke_tests() { log_info "Skipping smoke tests"; }
    ;;
  --build-only)
    log_info "Running build only"
    main() {
      check_prerequisites
      load_environment
      quality_checks
      build_apps
      log_success "Build completed"
    }
    ;;
  --help)
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --skip-tests    Skip quality checks and smoke tests"
    echo "  --build-only    Only build, don't deploy"
    echo "  --help         Show this help message"
    echo ""
    exit 0
    ;;
esac

# Run main function
main