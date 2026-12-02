# Bundle Size Testing Documentation

## Overview

The LiveSpark widget has a critical requirement to stay under **50KB when gzipped** to ensure optimal performance and SEO. This document describes the comprehensive bundle size validation system implemented to enforce this constraint.

## Testing Architecture

### 1. Automated Test Suite (`apps/widget/src/__tests__/bundle-size.test.ts`)

Comprehensive test suite that validates:

- ✅ Total bundle size < 50KB (gzipped)
- ✅ Individual file size limits
- ✅ Compression efficiency (>50% ratio)
- ✅ CSS size < 10KB
- ✅ No React code in Preact bundle
- ✅ Warning threshold at 40KB

**Run Tests:**
```bash
# From project root
pnpm test:bundle-size

# From widget directory
npm run test:bundle-size
```

### 2. Build-time Validation (Vite Plugin)

Real-time bundle size monitoring during builds:

- Displays size analysis after each build
- Warns when approaching 40KB limit
- Fails production builds if >50KB
- Shows optimization suggestions

**Configuration:** `apps/widget/vite.config.ts`

### 3. Pre-commit Hooks (`.pre-commit-config.yaml`)

Prevents commits that would exceed size limit:

- Builds widget before commit
- Blocks commit if >50KB
- Shows optimization suggestions
- Runs automatically via git hooks

**Setup Pre-commit:**
```bash
# Install pre-commit (one time)
pnpm pre-commit:install

# Run manually
pnpm pre-commit:run
```

### 4. CI/CD Pipeline (`.github/workflows/bundle-size-check.yml`)

GitHub Actions workflow that:

- Validates bundle size on every PR/push
- Comments on PRs with size analysis
- Compares size changes vs base branch
- Fails builds if limit exceeded
- Uploads bundle artifacts

**Triggers:**
- Push to main/master/develop
- Pull requests
- Changes to widget files

### 5. Detailed Reporting (`scripts/bundle-size-report.js`)

Advanced analysis tool providing:

- Historical size tracking
- Compression efficiency analysis
- Optimization suggestions
- Trend analysis
- File-by-file breakdown

**Generate Report:**
```bash
# From project root
pnpm size-report

# From widget directory
npm run size-report
```

## Size Limits and Thresholds

| Metric | Limit | Purpose |
|--------|-------|---------|
| **Total Bundle (gzipped)** | 50KB | Hard limit - builds fail |
| **Warning Threshold** | 40KB | Early warning system |
| **Individual JS Files** | 45KB | Prevent single large files |
| **CSS Files** | 10KB | Styling constraint |
| **Compression Ratio** | 50%+ | Efficiency validation |

## Commands Reference

### Development Commands
```bash
# Build and check size
pnpm build:widget

# Detailed size analysis
pnpm size-report

# Open bundle visualizer
pnpm --filter widget analyze

# Run size tests only
pnpm --filter widget test:bundle-size
```

### CI/Testing Commands
```bash
# Full test suite including bundle size
pnpm test

# Bundle size validation for CI
pnpm test:bundle-size:ci

# Pre-commit validation
pnpm pre-commit:run
```

## Bundle Analysis Tools

### 1. Bundle Visualizer
Interactive treemap showing bundle composition:
```bash
pnpm --filter widget build:analyze
# Opens apps/widget/dist/stats.html
```

### 2. Bundle Size History
Tracks size changes over time in `reports/bundle-size-history.json`

### 3. Compression Analysis
Shows gzip and brotli compression efficiency for each file

## Optimization Strategies

### When Bundle Size Approaches Limit:

1. **Remove Unused Dependencies**
   ```bash
   # Analyze dependencies
   npm ls --depth=0
   
   # Check for unused imports
   npx depcheck
   ```

2. **Enable Advanced Tree-shaking**
   ```typescript
   // Use specific imports
   import { specific } from 'library/specific';
   // Instead of
   import { specific } from 'library';
   ```

3. **Dynamic Imports for Non-critical Code**
   ```typescript
   // Lazy load features
   const AdvancedFeature = lazy(() => import('./AdvancedFeature'));
   ```

4. **Verify Preact Usage**
   ```typescript
   // Check vite.config.ts aliases
   resolve: {
     alias: {
       'react': 'preact/compat',
       'react-dom': 'preact/compat',
     }
   }
   ```

5. **Minimize CSS Bundle**
   ```bash
   # Use CSS purging
   # Configure Tailwind purge settings
   # Avoid unused utility classes
   ```

## Troubleshooting

### Common Issues:

1. **"Bundle size exceeds limit" in CI**
   - Check recent changes for new dependencies
   - Run `pnpm size-report` locally
   - Review optimization suggestions

2. **Pre-commit hook failing**
   - Ensure widget builds successfully
   - Check for file permission issues
   - Run `chmod +x scripts/pre-commit-bundle-check.sh`

3. **Compression ratio low**
   - Check for binary content in JS files
   - Remove debug code and console.logs
   - Ensure minification is enabled

4. **Test failures in CI but passes locally**
   - Ensure same Node.js version
   - Clear node_modules and reinstall
   - Check for platform-specific build differences

### Debug Commands:
```bash
# Verbose bundle analysis
DEBUG=1 pnpm build:widget

# Check file sizes manually
ls -la apps/widget/dist/

# Verify gzip compression
gzip -c apps/widget/dist/widget.js | wc -c
```

## Integration with Development Workflow

### Recommended Workflow:

1. **Before Development**
   ```bash
   # Check current size
   pnpm size-report
   ```

2. **During Development**
   ```bash
   # Monitor size during builds
   pnpm dev:widget
   # Size analysis appears after each build
   ```

3. **Before Commit**
   ```bash
   # Verify size compliance
   pnpm test:bundle-size
   # Pre-commit hook runs automatically
   ```

4. **In Pull Requests**
   - Review bundle size changes in PR comments
   - Address any size increases before merge

### Performance Monitoring:

- Monitor `reports/bundle-size-history.json` for trends
- Set up alerts for size increases >5%
- Regular reviews of bundle composition

## Configuration Files

- **Test Configuration**: `apps/widget/src/__tests__/bundle-size.test.ts`
- **Build Configuration**: `apps/widget/vite.config.ts`
- **CI Configuration**: `.github/workflows/bundle-size-check.yml`
- **Pre-commit Configuration**: `.pre-commit-config.yaml`
- **Reporting Script**: `scripts/bundle-size-report.js`

This comprehensive system ensures the LiveSpark widget maintains optimal performance by staying within the critical 50KB limit while providing developers with the tools and feedback needed to manage bundle size effectively.