# LiveSpark Testing Infrastructure

This document provides comprehensive information about the testing infrastructure for LiveSpark, including unit tests, integration tests, end-to-end tests, and performance testing.

## Overview

LiveSpark uses a comprehensive testing strategy that ensures code quality, performance, and reliability across all components:

- **Unit Tests**: Test individual functions and components in isolation
- **Integration Tests**: Test interactions between components and services
- **End-to-End Tests**: Test complete user workflows in real browsers
- **Bundle Size Tests**: Ensure the widget stays under 50KB
- **Performance Tests**: Monitor load times and bundle optimization
- **Security Tests**: Check for vulnerabilities and security issues

## Technology Stack

### Testing Frameworks
- **Vitest**: Fast unit test runner with great TypeScript support
- **Playwright**: Cross-browser end-to-end testing
- **React Testing Library**: Component testing utilities for React
- **Preact Testing Library**: Component testing utilities for Preact (widget)
- **Jest DOM**: Additional matchers for DOM testing

### Test Coverage
- **c8**: Istanbul-based coverage reporting
- **Codecov**: Coverage reporting and tracking
- Minimum coverage thresholds:
  - Widget: 95% (critical component)
  - Shared packages: 85%
  - Dashboard: 80%

## Running Tests

### Local Development

```bash
# Install dependencies
pnpm install

# Run all unit tests
pnpm test:unit

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:coverage

# Run integration tests (requires Supabase local)
pnpm test:integration

# Run E2E tests
pnpm test:e2e

# Check widget bundle size
pnpm test:bundle-size
```

### Individual Package Testing

```bash
# Widget tests (strict 95% coverage)
cd apps/widget
pnpm test:unit
pnpm test:coverage

# Dashboard tests
cd apps/dashboard
pnpm test:unit
pnpm test:integration

# Shared package tests
cd packages/shared
pnpm test:unit
pnpm test:integration
```

## Test Structure

### Unit Tests

#### Widget Tests (`apps/widget/src/__tests__/`)
- `components/ChatButton.test.tsx`: Chat button component tests
- `utils/sanitizer.test.ts`: HTML sanitization tests
- Critical focus: Bundle size impact and security

#### Dashboard Tests (`apps/dashboard/src/__tests__/`)
- `components/auth/LoginForm.test.tsx`: Authentication form tests
- `hooks/useAuth.test.ts`: Authentication hook tests
- Focus: User experience and authentication flows

#### Shared Package Tests (`packages/shared/src/__tests__/`)
- `services/realtime.test.ts`: WebSocket connection tests
- `services/message-queue.test.ts`: Message queuing and offline handling
- Focus: Reliability and connection management

### Integration Tests

Integration tests verify that components work correctly together:

```bash
# Example integration test structure
packages/shared/src/__tests__/integration/
├── supabase-connection.test.ts
├── real-time-flow.test.ts
└── message-delivery.test.ts
```

### End-to-End Tests

E2E tests simulate complete user workflows:

#### Test Files (`e2e/`)
- `widget-loading.spec.ts`: Widget initialization and loading
- `chat-flow.spec.ts`: Complete chat conversation flow
- `dashboard-login.spec.ts`: Agent authentication and dashboard

#### Key Test Scenarios
1. **Widget Loading**: Ensures widget loads without breaking host pages
2. **Chat Flow**: Visitor sends messages, receives responses
3. **Agent Dashboard**: Agent login, session management, real-time updates
4. **Cross-browser**: Tests run on Chrome, Firefox, Safari, Edge
5. **Mobile Responsive**: Tests on various mobile viewports

## Test Configuration

### Vitest Configuration
Each package has its own `vitest.config.ts`:

```typescript
export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['../../test/setup.ts'],
    coverage: {
      thresholds: {
        global: {
          branches: 95, // Widget: 95%, others: 80-85%
          functions: 95,
          lines: 95,
          statements: 95,
        },
      },
    },
  },
});
```

### Playwright Configuration
Cross-browser testing setup:

```typescript
export default defineConfig({
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'Mobile Chrome', use: { ...devices['Pixel 5'] } },
    { name: 'Mobile Safari', use: { ...devices['iPhone 12'] } },
  ],
});
```

## Critical Test Requirements

### Widget Bundle Size (CRITICAL)
The widget MUST stay under 50KB compressed:

```bash
# Automated check
pnpm test:bundle-size

# Manual check
pnpm build:widget
ls -lah apps/widget/dist/widget.js
gzip -c apps/widget/dist/widget.js | wc -c
```

### Security Testing
All user input must be sanitized:

```typescript
// Example security test
test('should prevent XSS attacks', () => {
  const maliciousInput = '<script>alert("xss")</script>';
  const sanitized = sanitizeHtml(maliciousInput);
  expect(sanitized).not.toContain('<script>');
});
```

### Performance Testing
Widget must load within performance budgets:
- Initial load: <100ms
- Bundle size: <50KB
- Memory usage: <10MB
- No memory leaks

## Continuous Integration

### GitHub Actions Workflow
The CI pipeline runs comprehensive tests:

1. **Unit Tests**: All packages
2. **Integration Tests**: With Supabase local instance
3. **E2E Tests**: Cross-browser testing
4. **Bundle Size Check**: Enforces 50KB limit
5. **Security Audit**: Vulnerability scanning
6. **Coverage Report**: Enforces coverage thresholds

### Quality Gates
- All tests must pass
- Coverage must meet thresholds
- Bundle size must be under 50KB
- No high/critical security vulnerabilities
- Lighthouse performance score >80

## Test Data and Mocks

### Mock Data (`test/fixtures/`)
Centralized test data for consistency:

```typescript
export const mockMessages = [
  {
    id: 'msg-1',
    content: 'Hello, world!',
    sender_type: 'visitor',
    // ...
  },
];
```

### Test Helpers (`test/utils/`)
Reusable testing utilities:

```typescript
export const createMockSupabaseClient = () => ({
  auth: { /* mocked methods */ },
  from: vi.fn(() => ({ /* mocked query builder */ })),
  // ...
});
```

## Performance and Optimization Testing

### Bundle Analysis
Monitor bundle composition:

```bash
# Generate bundle analysis
pnpm build:widget
pnpm analyze:widget

# Check for unused dependencies
npx depcheck
```

### Lighthouse CI
Automated performance testing:

```bash
# Run Lighthouse tests
pnpm build
lhci autorun
```

Performance budgets:
- Performance: >80
- Accessibility: >90
- Best Practices: >80
- SEO: >80

## Testing Best Practices

### Unit Tests
1. Test behavior, not implementation
2. Use descriptive test names
3. Follow AAA pattern (Arrange, Act, Assert)
4. Mock external dependencies
5. Test edge cases and error conditions

### Integration Tests
1. Test realistic user scenarios
2. Use actual data structures
3. Verify error handling
4. Test async operations properly
5. Clean up after each test

### E2E Tests
1. Test critical user paths
2. Use data-testid attributes for reliable selection
3. Handle flaky tests with proper waits
4. Test on multiple browsers and devices
5. Take screenshots on failures

### Performance Tests
1. Set realistic performance budgets
2. Test under various conditions
3. Monitor bundle size continuously
4. Test memory usage and leaks
5. Verify loading performance

## Debugging Tests

### Local Debugging

```bash
# Run tests in debug mode
pnpm test:unit --reporter=verbose

# Run specific test file
pnpm vitest run src/__tests__/components/ChatButton.test.tsx

# Run tests in UI mode
pnpm vitest --ui

# Debug E2E tests
pnpm playwright test --debug
```

### CI Debugging
- Check GitHub Actions logs
- Download Playwright reports
- Review coverage reports
- Check bundle size analysis

## Test Coverage Reports

Coverage reports are generated automatically:

- **Local**: `coverage/` directory in each package
- **CI**: Uploaded to Codecov
- **Thresholds**: Enforced in CI pipeline

View coverage locally:
```bash
pnpm test:coverage
open coverage/index.html
```

## Contributing to Tests

When adding new features:

1. **Write tests first** (TDD approach)
2. **Ensure adequate coverage** (meet package thresholds)
3. **Test edge cases** and error conditions
4. **Update E2E tests** for user-facing features
5. **Document test rationale** in comments

### Pull Request Checklist
- [ ] All tests pass locally
- [ ] Coverage meets thresholds
- [ ] Bundle size check passes
- [ ] E2E tests cover new features
- [ ] Security implications tested
- [ ] Performance impact assessed

## Troubleshooting

### Common Issues

**Tests timeout**
- Increase timeout in test config
- Check for infinite loops or unresolved promises
- Verify mock implementations

**Bundle size exceeded**
- Run bundle analyzer
- Remove unused dependencies
- Optimize imports (use tree-shaking)
- Consider code splitting

**E2E tests flaky**
- Add proper wait conditions
- Use data-testid instead of CSS selectors
- Check for race conditions
- Verify test isolation

**Coverage not met**
- Identify uncovered code with coverage reports
- Add missing test cases
- Remove dead code
- Consider excluding non-testable code

### Getting Help
- Check test logs and error messages
- Review similar tests for patterns
- Consult testing documentation
- Ask team members for guidance

## Future Improvements

### Planned Enhancements
- Visual regression testing with Chromatic
- Contract testing for API endpoints
- Accessibility testing automation
- Performance monitoring integration
- Test parallelization optimization

### Monitoring and Metrics
- Test execution time tracking
- Flaky test identification
- Coverage trend monitoring
- Bundle size evolution tracking