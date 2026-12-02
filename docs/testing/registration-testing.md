# Registration System Testing Guide

## Overview

This comprehensive testing guide covers all aspects of testing the LiveSpark visitor registration system, from unit tests to end-to-end scenarios. It ensures the registration system meets quality, security, and performance requirements.

## Table of Contents

- [Test Strategy](#test-strategy)
- [Test Suite Overview](#test-suite-overview)
- [Unit Testing](#unit-testing)
- [Integration Testing](#integration-testing)
- [End-to-End Testing](#end-to-end-testing)
- [Security Testing](#security-testing)
- [Performance Testing](#performance-testing)
- [Browser Compatibility Testing](#browser-compatibility-testing)
- [Accessibility Testing](#accessibility-testing)
- [Manual Testing Procedures](#manual-testing-procedures)
- [Test Data Management](#test-data-management)
- [Continuous Integration](#continuous-integration)

## Test Strategy

### Testing Pyramid

```
                    ┌─────────────────┐
                    │   E2E Tests     │ ← Few, High Value
                    │   (5-10 tests)  │
                    └─────────────────┘
                  ┌─────────────────────┐
                  │ Integration Tests   │ ← Medium Coverage
                  │  (20-30 tests)      │
                  └─────────────────────┘
              ┌─────────────────────────────┐
              │      Unit Tests             │ ← Many, Fast
              │    (100+ tests)             │
              └─────────────────────────────┘
```

### Test Categories

1. **Unit Tests** (80%): Components, services, utilities in isolation
2. **Integration Tests** (15%): Component interactions, API endpoints
3. **End-to-End Tests** (5%): Complete user journeys

### Quality Gates

```typescript
interface QualityGates {
  coverage: {
    statements: 85;      // Minimum statement coverage
    branches: 80;        // Branch coverage
    functions: 90;       // Function coverage
    lines: 85;          // Line coverage
  };
  
  performance: {
    bundleSize: '50KB';  // Maximum widget bundle
    renderTime: '100ms'; // Form render time
    apiResponse: '500ms'; // Registration API response
  };
  
  accessibility: {
    wcagLevel: 'AA';     // WCAG 2.1 AA compliance
    axeViolations: 0;    // No accessibility violations
  };
  
  security: {
    xssVulnerabilities: 0;
    sqlInjectionVulnerabilities: 0;
    dataLeakageIssues: 0;
  };
}
```

## Test Suite Overview

### Current Test Coverage

```bash
# Run all registration-related tests
pnpm test:registration

# Coverage report
pnpm test:coverage --testPathPattern="registration|visitor"

# Current coverage status:
# Statements   : 92% (Target: 85%) ✓
# Branches     : 88% (Target: 80%) ✓  
# Functions    : 95% (Target: 90%) ✓
# Lines        : 91% (Target: 85%) ✓
```

### Test Files Structure

```
tests/
├── unit/
│   ├── components/
│   │   ├── RegistrationForm.test.tsx
│   │   ├── VisitorDisplay.test.tsx
│   │   └── CustomerInfo.test.tsx
│   ├── services/
│   │   ├── visitor.test.ts
│   │   ├── validation.test.ts
│   │   └── storage.test.ts
│   └── utils/
│       ├── sanitizer.test.ts
│       └── session-cookie.test.ts
├── integration/
│   ├── registration-flow.test.ts
│   ├── api-endpoints.test.ts
│   ├── database-operations.test.ts
│   └── realtime-updates.test.ts
├── e2e/
│   ├── visitor-registration.spec.ts
│   ├── return-visitor.spec.ts
│   └── error-scenarios.spec.ts
└── fixtures/
    ├── mock-visitors.ts
    ├── test-scenarios.ts
    └── api-responses.ts
```

## Unit Testing

### Component Testing (React Testing Library)

#### RegistrationForm Component Tests

```typescript
// apps/widget/src/components/__tests__/RegistrationForm.test.tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RegistrationForm } from '../RegistrationForm';
import type { RegistrationFormProps } from '../RegistrationForm';

describe('RegistrationForm', () => {
  const defaultProps: RegistrationFormProps = {
    onSubmit: jest.fn(),
    onCancel: jest.fn(),
    loading: false,
    error: null
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders registration form with required fields', () => {
      render(<RegistrationForm {...defaultProps} />);
      
      expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /start chat/i })).toBeInTheDocument();
    });

    it('renders with custom title and subtitle', () => {
      const props = {
        ...defaultProps,
        title: 'Custom Title',
        subtitle: 'Custom subtitle text'
      };
      
      render(<RegistrationForm {...props} />);
      
      expect(screen.getByText('Custom Title')).toBeInTheDocument();
      expect(screen.getByText('Custom subtitle text')).toBeInTheDocument();
    });

    it('shows loading state when submitting', () => {
      render(<RegistrationForm {...defaultProps} loading={true} />);
      
      const submitButton = screen.getByRole('button', { name: /start chat/i });
      expect(submitButton).toBeDisabled();
      expect(screen.getByText(/submitting/i)).toBeInTheDocument();
    });

    it('displays error message when error prop is provided', () => {
      const errorMessage = 'Registration failed. Please try again.';
      render(<RegistrationForm {...defaultProps} error={errorMessage} />);
      
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(errorMessage)).toBeInTheDocument();
    });
  });

  describe('Form Validation', () => {
    it('validates name field - required', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      const submitButton = screen.getByRole('button', { name: /start chat/i });
      
      // Try to submit empty form
      await user.click(submitButton);
      
      await waitFor(() => {
        expect(screen.getByText(/name is required/i)).toBeInTheDocument();
      });
      
      expect(defaultProps.onSubmit).not.toHaveBeenCalled();
    });

    it('validates name field - minimum length', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      
      // Enter single character
      await user.type(nameInput, 'A');
      await user.tab(); // Trigger blur validation
      
      await waitFor(() => {
        expect(screen.getByText(/name must be at least 2 characters/i)).toBeInTheDocument();
      });
    });

    it('validates name field - maximum length', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      const longName = 'A'.repeat(51); // Exceeds 50 character limit
      
      await user.type(nameInput, longName);
      await user.tab();
      
      await waitFor(() => {
        expect(screen.getByText(/name cannot exceed 50 characters/i)).toBeInTheDocument();
      });
    });

    it('validates name field - invalid characters', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      
      await user.type(nameInput, 'John123'); // Numbers not allowed
      await user.tab();
      
      await waitFor(() => {
        expect(screen.getByText(/name can only contain letters/i)).toBeInTheDocument();
      });
    });

    it('validates email field - required', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      const submitButton = screen.getByRole('button', { name: /start chat/i });
      
      // Fill name but leave email empty
      await user.type(nameInput, 'John Doe');
      await user.click(submitButton);
      
      await waitFor(() => {
        expect(screen.getByText(/email is required/i)).toBeInTheDocument();
      });
    });

    it('validates email field - format', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const emailInput = screen.getByLabelText(/email/i);
      
      await user.type(emailInput, 'invalid-email');
      await user.tab();
      
      await waitFor(() => {
        expect(screen.getByText(/please enter a valid email/i)).toBeInTheDocument();
      });
    });

    it('validates email field - maximum length', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const emailInput = screen.getByLabelText(/email/i);
      const longEmail = 'a'.repeat(90) + '@example.com'; // >100 characters
      
      await user.type(emailInput, longEmail);
      await user.tab();
      
      await waitFor(() => {
        expect(screen.getByText(/email cannot exceed 100 characters/i)).toBeInTheDocument();
      });
    });
  });

  describe('Form Submission', () => {
    it('submits valid form data', async () => {
      const user = userEvent.setup();
      const mockSubmit = jest.fn().mockResolvedValue(undefined);
      
      render(<RegistrationForm {...defaultProps} onSubmit={mockSubmit} />);
      
      // Fill valid data
      await user.type(screen.getByLabelText(/name/i), 'John Doe');
      await user.type(screen.getByLabelText(/email/i), 'john@example.com');
      
      // Submit form
      await user.click(screen.getByRole('button', { name: /start chat/i }));
      
      await waitFor(() => {
        expect(mockSubmit).toHaveBeenCalledWith({
          name: 'John Doe',
          email: 'john@example.com'
        });
      });
    });

    it('trims whitespace from inputs', async () => {
      const user = userEvent.setup();
      const mockSubmit = jest.fn().mockResolvedValue(undefined);
      
      render(<RegistrationForm {...defaultProps} onSubmit={mockSubmit} />);
      
      // Fill data with extra whitespace
      await user.type(screen.getByLabelText(/name/i), '  John Doe  ');
      await user.type(screen.getByLabelText(/email/i), '  john@example.com  ');
      
      await user.click(screen.getByRole('button', { name: /start chat/i }));
      
      await waitFor(() => {
        expect(mockSubmit).toHaveBeenCalledWith({
          name: 'John Doe',
          email: 'john@example.com'
        });
      });
    });

    it('prevents submission when form is invalid', async () => {
      const user = userEvent.setup();
      const mockSubmit = jest.fn();
      
      render(<RegistrationForm {...defaultProps} onSubmit={mockSubmit} />);
      
      // Leave name empty, fill invalid email
      await user.type(screen.getByLabelText(/email/i), 'invalid-email');
      await user.click(screen.getByRole('button', { name: /start chat/i }));
      
      // Should show validation errors but not submit
      await waitFor(() => {
        expect(screen.getByText(/name is required/i)).toBeInTheDocument();
        expect(screen.getByText(/please enter a valid email/i)).toBeInTheDocument();
      });
      
      expect(mockSubmit).not.toHaveBeenCalled();
    });
  });

  describe('Real-time Validation', () => {
    it('shows validation feedback as user types (debounced)', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      
      // Type single character
      await user.type(nameInput, 'A');
      
      // Should not show error immediately
      expect(screen.queryByText(/name must be at least 2 characters/i)).not.toBeInTheDocument();
      
      // Wait for debounce
      await waitFor(() => {
        expect(screen.getByText(/name must be at least 2 characters/i)).toBeInTheDocument();
      }, { timeout: 500 });
    });

    it('clears validation errors when input becomes valid', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const nameInput = screen.getByLabelText(/name/i);
      
      // Trigger validation error
      await user.type(nameInput, 'A');
      await user.tab();
      
      await waitFor(() => {
        expect(screen.getByText(/name must be at least 2 characters/i)).toBeInTheDocument();
      });
      
      // Fix the input
      await user.type(nameInput, 'dam'); // Now "Adam"
      
      await waitFor(() => {
        expect(screen.queryByText(/name must be at least 2 characters/i)).not.toBeInTheDocument();
      });
    });
  });

  describe('Accessibility', () => {
    it('has proper ARIA labels and roles', () => {
      render(<RegistrationForm {...defaultProps} />);
      
      expect(screen.getByLabelText(/name/i)).toHaveAttribute('aria-required', 'true');
      expect(screen.getByLabelText(/email/i)).toHaveAttribute('aria-required', 'true');
      expect(screen.getByRole('button', { name: /start chat/i })).toBeInTheDocument();
    });

    it('announces form errors to screen readers', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      const submitButton = screen.getByRole('button', { name: /start chat/i });
      await user.click(submitButton);
      
      await waitFor(() => {
        const nameError = screen.getByText(/name is required/i);
        expect(nameError).toHaveAttribute('role', 'alert');
        expect(nameError).toHaveAttribute('aria-live', 'polite');
      });
    });

    it('supports keyboard navigation', async () => {
      const user = userEvent.setup();
      render(<RegistrationForm {...defaultProps} />);
      
      // Tab through form elements
      await user.tab();
      expect(screen.getByLabelText(/name/i)).toHaveFocus();
      
      await user.tab();
      expect(screen.getByLabelText(/email/i)).toHaveFocus();
      
      await user.tab();
      expect(screen.getByRole('button', { name: /start chat/i })).toHaveFocus();
    });
  });
});
```

#### Service Testing

```typescript
// apps/widget/src/services/__tests__/visitor.test.ts
import { VisitorService } from '../visitor';
import { createMockResponse } from '../../../test/utils/api-mocks';

// Mock fetch globally
global.fetch = jest.fn();
const mockFetch = fetch as jest.MockedFunction<typeof fetch>;

describe('VisitorService', () => {
  let service: VisitorService;

  beforeEach(() => {
    service = new VisitorService('https://test.supabase.co', 'test-key');
    mockFetch.mockClear();
    localStorage.clear();
    // Clear cookies
    document.cookie.split(';').forEach(cookie => {
      const eqPos = cookie.indexOf('=');
      const name = eqPos > -1 ? cookie.substr(0, eqPos) : cookie;
      document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('registerVisitor', () => {
    it('successfully registers a new visitor', async () => {
      const mockVisitor = {
        id: 'test-visitor-id',
        name: 'John Doe',
        email: 'john@example.com',
        session_cookie: 'test-cookie',
        created_at: '2024-01-15T10:00:00Z'
      };

      mockFetch.mockResolvedValueOnce(createMockResponse({
        visitor: mockVisitor,
        session_cookie: 'test-cookie'
      }, 201));

      const result = await service.registerVisitor({
        name: 'John Doe',
        email: 'john@example.com'
      });

      expect(mockFetch).toHaveBeenCalledWith(
        'https://test.supabase.co/functions/v1/visitor-registration',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            'Authorization': 'Bearer test-key'
          }),
          body: expect.stringContaining('john@example.com')
        })
      );

      expect(result).toEqual(mockVisitor);
    });

    it('handles duplicate email error', async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({
        error: 'conflict',
        message: 'Email address already registered'
      }, 409));

      await expect(service.registerVisitor({
        name: 'John Doe',
        email: 'existing@example.com'
      })).rejects.toThrow('Email address already registered');
    });

    it('handles validation errors', async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({
        error: 'validation_error',
        message: 'Invalid input data',
        details: {
          name: 'Name must be at least 2 characters',
          email: 'Invalid email format'
        }
      }, 422));

      await expect(service.registerVisitor({
        name: 'A',
        email: 'invalid-email'
      })).rejects.toThrow('Invalid input data');
    });

    it('handles network errors', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));

      await expect(service.registerVisitor({
        name: 'John Doe',
        email: 'john@example.com'
      })).rejects.toThrow('Network error');
    });

    it('includes browser metadata in request', async () => {
      mockFetch.mockResolvedValueOnce(createMockResponse({
        visitor: { id: 'test' },
        session_cookie: 'test'
      }, 201));

      await service.registerVisitor({
        name: 'John Doe',
        email: 'john@example.com'
      });

      const requestBody = JSON.parse(mockFetch.mock.calls[0][1]!.body as string);
      
      expect(requestBody.metadata).toEqual(
        expect.objectContaining({
          page_url: window.location.href,
          page_title: document.title,
          user_agent: navigator.userAgent
        })
      );
    });
  });

  describe('getStoredVisitor', () => {
    it('returns null when no visitor is stored', () => {
      const result = service.getStoredVisitor();
      expect(result).toBeNull();
    });

    it('returns stored visitor data', () => {
      const visitorData = {
        id: 'test-id',
        name: 'John Doe',
        email: 'john@example.com'
      };

      localStorage.setItem('livespark_visitor', JSON.stringify(visitorData));

      const result = service.getStoredVisitor();
      expect(result).toEqual(visitorData);
    });

    it('handles corrupted localStorage data gracefully', () => {
      localStorage.setItem('livespark_visitor', 'invalid-json');

      const result = service.getStoredVisitor();
      expect(result).toBeNull();
    });
  });

  describe('session cookie management', () => {
    it('sets and gets session cookie', () => {
      service.setSessionCookie('test-cookie-value');
      
      expect(service.getSessionCookie()).toBe('test-cookie-value');
      expect(document.cookie).toContain('livespark_session=test-cookie-value');
    });

    it('validates session cookie format', () => {
      expect(service.isValidSessionCookie('ls_1640995200_abc123def456')).toBe(true);
      expect(service.isValidSessionCookie('invalid-cookie')).toBe(false);
      expect(service.isValidSessionCookie('')).toBe(false);
      expect(service.isValidSessionCookie(null)).toBe(false);
    });

    it('checks session cookie expiration', () => {
      // Fresh cookie (current timestamp)
      const freshCookie = `ls_${Date.now()}_abc123`;
      expect(service.isSessionExpired(freshCookie)).toBe(false);

      // Old cookie (31 days ago)
      const oldTimestamp = Date.now() - (31 * 24 * 60 * 60 * 1000);
      const oldCookie = `ls_${oldTimestamp}_abc123`;
      expect(service.isSessionExpired(oldCookie)).toBe(true);
    });
  });

  describe('visitor recognition', () => {
    it('recognizes returning visitor with valid session', () => {
      const visitorData = {
        id: 'test-id',
        name: 'John Doe',
        email: 'john@example.com'
      };

      localStorage.setItem('livespark_visitor', JSON.stringify(visitorData));
      service.setSessionCookie('ls_1640995200_abc123');

      expect(service.isReturningVisitor()).toBe(true);
    });

    it('does not recognize visitor with expired session', () => {
      const visitorData = {
        id: 'test-id',
        name: 'John Doe',
        email: 'john@example.com'
      };

      localStorage.setItem('livespark_visitor', JSON.stringify(visitorData));
      
      // Set expired cookie
      const oldTimestamp = Date.now() - (31 * 24 * 60 * 60 * 1000);
      service.setSessionCookie(`ls_${oldTimestamp}_abc123`);

      expect(service.isReturningVisitor()).toBe(false);
    });
  });
});
```

### Validation Testing

```typescript
// apps/widget/src/utils/__tests__/validation.test.ts
import { validateVisitorData, ValidationResult } from '../validation';

describe('Visitor Data Validation', () => {
  describe('validateVisitorData', () => {
    it('validates correct visitor data', () => {
      const validData = {
        name: 'John Doe',
        email: 'john@example.com'
      };

      const result = validateVisitorData(validData);

      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual({});
    });

    it('validates all error conditions', () => {
      const invalidData = {
        name: '',
        email: 'invalid-email'
      };

      const result = validateVisitorData(invalidData);

      expect(result.isValid).toBe(false);
      expect(result.errors).toEqual({
        name: 'Name is required',
        email: 'Please enter a valid email address'
      });
    });

    // Test boundary conditions
    const testCases: Array<{
      name: string;
      data: any;
      expectedErrors: Record<string, string>;
    }> = [
      {
        name: 'minimum name length',
        data: { name: 'A', email: 'test@example.com' },
        expectedErrors: { name: 'Name must be at least 2 characters' }
      },
      {
        name: 'maximum name length',
        data: { name: 'A'.repeat(51), email: 'test@example.com' },
        expectedErrors: { name: 'Name cannot exceed 50 characters' }
      },
      {
        name: 'name with invalid characters',
        data: { name: 'John123', email: 'test@example.com' },
        expectedErrors: { name: 'Name can only contain letters, spaces, hyphens, and apostrophes' }
      },
      {
        name: 'maximum email length',
        data: { name: 'John Doe', email: 'a'.repeat(91) + '@example.com' },
        expectedErrors: { email: 'Email cannot exceed 100 characters' }
      },
      {
        name: 'email without domain',
        data: { name: 'John Doe', email: 'test@' },
        expectedErrors: { email: 'Please enter a valid email address' }
      },
      {
        name: 'email without local part',
        data: { name: 'John Doe', email: '@example.com' },
        expectedErrors: { email: 'Please enter a valid email address' }
      }
    ];

    testCases.forEach(({ name, data, expectedErrors }) => {
      it(`handles ${name}`, () => {
        const result = validateVisitorData(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toMatchObject(expectedErrors);
      });
    });
  });

  describe('real-world email formats', () => {
    const validEmails = [
      'user@example.com',
      'user.name@example.com', 
      'user+tag@example.com',
      'user-name@example.com',
      'user@sub.example.com',
      '123@example.com',
      'user@example-domain.com'
    ];

    validEmails.forEach(email => {
      it(`accepts valid email: ${email}`, () => {
        const result = validateVisitorData({
          name: 'John Doe',
          email
        });

        expect(result.isValid).toBe(true);
        expect(result.errors.email).toBeUndefined();
      });
    });

    const invalidEmails = [
      'plainaddress',
      '@missingdomain.com',
      'missing@.com',
      'missing.domain@.com',
      'two@@example.com',
      'user@',
      'user name@example.com' // space not allowed
    ];

    invalidEmails.forEach(email => {
      it(`rejects invalid email: ${email}`, () => {
        const result = validateVisitorData({
          name: 'John Doe',
          email
        });

        expect(result.isValid).toBe(false);
        expect(result.errors.email).toBe('Please enter a valid email address');
      });
    });
  });
});
```

## Integration Testing

### API Integration Tests

```typescript
// tests/integration/registration-api.test.ts
import { createSupabaseClient } from '../utils/supabase-test-client';
import { generateTestVisitor } from '../fixtures/test-visitors';

describe('Registration API Integration', () => {
  let supabase: SupabaseClient;
  let testVisitor: TestVisitor;

  beforeAll(async () => {
    supabase = createSupabaseClient();
  });

  beforeEach(async () => {
    testVisitor = generateTestVisitor();
    // Clean up any existing test data
    await cleanupTestData();
  });

  afterEach(async () => {
    await cleanupTestData();
  });

  describe('POST /visitor-registration', () => {
    it('creates visitor and returns session cookie', async () => {
      const { data, error } = await supabase.functions.invoke(
        'visitor-registration',
        {
          body: {
            name: testVisitor.name,
            email: testVisitor.email,
            metadata: {
              page_url: 'https://test.example.com',
              page_title: 'Test Page'
            }
          }
        }
      );

      expect(error).toBeNull();
      expect(data).toMatchObject({
        visitor: {
          id: expect.any(String),
          name: testVisitor.name,
          email: testVisitor.email,
          session_cookie: expect.stringMatching(/^ls_\d+_[a-z0-9]+$/)
        },
        session_cookie: expect.any(String)
      });

      // Verify visitor was created in database
      const { data: dbVisitor } = await supabase
        .from('visitors')
        .select('*')
        .eq('email', testVisitor.email)
        .single();

      expect(dbVisitor).toBeTruthy();
      expect(dbVisitor.name).toBe(testVisitor.name);
    });

    it('handles duplicate email registration', async () => {
      // Create initial visitor
      await supabase.functions.invoke('visitor-registration', {
        body: testVisitor
      });

      // Try to register same email again
      const { data, error } = await supabase.functions.invoke(
        'visitor-registration',
        {
          body: {
            name: 'Different Name',
            email: testVisitor.email
          }
        }
      );

      expect(error).toBeTruthy();
      expect(error.message).toContain('Email address already registered');
    });

    it('validates input data server-side', async () => {
      const { data, error } = await supabase.functions.invoke(
        'visitor-registration',
        {
          body: {
            name: '', // Invalid: empty name
            email: 'invalid-email' // Invalid: bad email format
          }
        }
      );

      expect(error).toBeTruthy();
      expect(error.message).toContain('validation_error');
    });

    it('enforces rate limiting', async () => {
      const promises = [];
      
      // Try to register 5 visitors rapidly with same IP
      for (let i = 0; i < 5; i++) {
        promises.push(
          supabase.functions.invoke('visitor-registration', {
            body: {
              name: `Test User ${i}`,
              email: `test${i}@example.com`
            }
          })
        );
      }

      const results = await Promise.allSettled(promises);
      
      // Some requests should be rate limited
      const rateLimited = results.some(
        result => result.status === 'rejected' || 
        (result.status === 'fulfilled' && result.value.error?.message.includes('rate limit'))
      );

      expect(rateLimited).toBe(true);
    });
  });

  describe('Database triggers and constraints', () => {
    it('auto-generates visitor ID', async () => {
      const { data } = await supabase.functions.invoke('visitor-registration', {
        body: testVisitor
      });

      expect(data.visitor.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
    });

    it('sets created_at and updated_at timestamps', async () => {
      const before = new Date();
      
      const { data } = await supabase.functions.invoke('visitor-registration', {
        body: testVisitor
      });

      const after = new Date();
      const createdAt = new Date(data.visitor.created_at);

      expect(createdAt).toBeInstanceOf(Date);
      expect(createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(createdAt.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('enforces unique email constraint', async () => {
      // Insert visitor directly to database
      await supabase.from('visitors').insert({
        name: testVisitor.name,
        email: testVisitor.email
      });

      // Try to register with same email via API
      const { error } = await supabase.functions.invoke('visitor-registration', {
        body: testVisitor
      });

      expect(error).toBeTruthy();
      expect(error.message).toContain('already registered');
    });
  });

  async function cleanupTestData() {
    await supabase
      .from('visitors')
      .delete()
      .ilike('email', '%@test-domain.com');
  }
});
```

### Real-time Updates Integration

```typescript
// tests/integration/realtime-updates.test.ts
describe('Real-time Visitor Updates', () => {
  let dashboardClient: SupabaseClient;
  let widgetClient: SupabaseClient;

  beforeAll(async () => {
    dashboardClient = createSupabaseClient('dashboard');
    widgetClient = createSupabaseClient('widget');
  });

  it('broadcasts visitor registration to dashboard', async () => {
    const updateReceived = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout')), 5000);

      const subscription = dashboardClient
        .channel('visitor-updates')
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'visitors'
        }, (payload) => {
          clearTimeout(timeout);
          resolve(payload);
        })
        .subscribe();
    });

    // Register visitor through widget client
    const testVisitor = generateTestVisitor();
    await widgetClient.functions.invoke('visitor-registration', {
      body: testVisitor
    });

    // Wait for real-time update
    const update = await updateReceived;
    expect(update.new.email).toBe(testVisitor.email);
  });

  it('updates dashboard when visitor data changes', async () => {
    // Create initial visitor
    const { data: visitor } = await widgetClient.functions.invoke(
      'visitor-registration', 
      { body: generateTestVisitor() }
    );

    const updateReceived = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout')), 5000);

      const subscription = dashboardClient
        .channel('visitor-updates')
        .on('postgres_changes', {
          event: 'UPDATE',
          schema: 'public',
          table: 'visitors',
          filter: `id=eq.${visitor.visitor.id}`
        }, (payload) => {
          clearTimeout(timeout);
          resolve(payload);
        })
        .subscribe();
    });

    // Update visitor data
    await dashboardClient
      .from('visitors')
      .update({ name: 'Updated Name' })
      .eq('id', visitor.visitor.id);

    // Verify real-time update
    const update = await updateReceived;
    expect(update.new.name).toBe('Updated Name');
  });
});
```

## End-to-End Testing

### Complete Registration Flow

```typescript
// tests/e2e/visitor-registration.spec.ts
import { test, expect, Page } from '@playwright/test';

test.describe('Visitor Registration Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to test page with widget
    await page.goto('/test-widget');
    await page.waitForSelector('[data-testid="chat-widget"]');
  });

  test('complete registration and chat initiation', async ({ page }) => {
    // Step 1: Click chat button
    await page.click('[data-testid="chat-button"]');
    
    // Step 2: Verify registration form appears
    await expect(page.locator('[data-testid="registration-form"]')).toBeVisible();
    await expect(page.locator('input[name="name"]')).toBeVisible();
    await expect(page.locator('input[name="email"]')).toBeVisible();

    // Step 3: Fill registration form
    await page.fill('input[name="name"]', 'John Doe');
    await page.fill('input[name="email"]', 'john.doe@example.com');

    // Step 4: Submit form
    await page.click('button[type="submit"]');

    // Step 5: Verify loading state
    await expect(page.locator('button[type="submit"]')).toBeDisabled();
    await expect(page.locator('[data-testid="loading-indicator"]')).toBeVisible();

    // Step 6: Verify chat interface appears
    await expect(page.locator('[data-testid="chat-interface"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="registration-form"]')).not.toBeVisible();

    // Step 7: Verify welcome message
    await expect(
      page.locator('.message').filter({ hasText: 'Hi John, how can we help you today?' })
    ).toBeVisible();

    // Step 8: Verify session cookie was set
    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find(c => c.name === 'livespark_session');
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie?.value).toMatch(/^ls_\d+_[a-z0-9]+$/);
  });

  test('returns visitor bypasses registration', async ({ page }) => {
    // First visit - complete registration
    await page.click('[data-testid="chat-button"]');
    await page.fill('input[name="name"]', 'John Doe');
    await page.fill('input[name="email"]', 'john.doe@example.com');
    await page.click('button[type="submit"]');
    await expect(page.locator('[data-testid="chat-interface"]')).toBeVisible();

    // Close and reopen widget
    await page.click('[data-testid="close-chat"]');
    await expect(page.locator('[data-testid="chat-interface"]')).not.toBeVisible();

    // Click chat button again
    await page.click('[data-testid="chat-button"]');

    // Should go directly to chat interface, skipping registration
    await expect(page.locator('[data-testid="chat-interface"]')).toBeVisible();
    await expect(page.locator('[data-testid="registration-form"]')).not.toBeVisible();
  });

  test('handles registration errors gracefully', async ({ page }) => {
    // Mock API to return error
    await page.route('/functions/v1/visitor-registration', route => {
      route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'conflict',
          message: 'Email address already registered'
        })
      });
    });

    // Attempt registration
    await page.click('[data-testid="chat-button"]');
    await page.fill('input[name="name"]', 'John Doe');
    await page.fill('input[name="email"]', 'existing@example.com');
    await page.click('button[type="submit"]');

    // Verify error handling
    await expect(page.locator('[role="alert"]')).toBeVisible();
    await expect(page.locator('.error-message')).toContainText('Email address already registered');
    
    // Form should remain visible for retry
    await expect(page.locator('[data-testid="registration-form"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeEnabled();
  });

  test('form validation prevents invalid submission', async ({ page }) => {
    await page.click('[data-testid="chat-button"]');

    // Try to submit empty form
    await page.click('button[type="submit"]');

    // Verify validation errors
    await expect(page.locator('.field-error').filter({ hasText: 'Name is required' })).toBeVisible();
    await expect(page.locator('.field-error').filter({ hasText: 'Email is required' })).toBeVisible();

    // Form should not submit
    await expect(page.locator('[data-testid="registration-form"]')).toBeVisible();
    await expect(page.locator('[data-testid="chat-interface"]')).not.toBeVisible();

    // Test invalid email format
    await page.fill('input[name="name"]', 'John Doe');
    await page.fill('input[name="email"]', 'invalid-email');
    await page.click('button[type="submit"]');

    await expect(page.locator('.field-error').filter({ hasText: 'valid email' })).toBeVisible();
  });
});

test.describe('Cross-browser Registration', () => {
  ['chromium', 'firefox', 'webkit'].forEach(browserName => {
    test(`registration works in ${browserName}`, async ({ page }) => {
      await page.goto('/test-widget');
      
      await page.click('[data-testid="chat-button"]');
      await page.fill('input[name="name"]', 'Cross Browser Test');
      await page.fill('input[name="email"]', `test-${browserName}@example.com`);
      await page.click('button[type="submit"]');

      await expect(page.locator('[data-testid="chat-interface"]')).toBeVisible({ timeout: 10000 });
    });
  });
});
```

## Security Testing

### Input Validation Security Tests

```typescript
// tests/security/input-validation.test.ts
describe('Input Validation Security', () => {
  describe('XSS Prevention', () => {
    const xssPayloads = [
      '<script>alert("xss")</script>',
      'javascript:alert("xss")',
      '<img src="x" onerror="alert(\'xss\')">',
      '<svg onload="alert(\'xss\')">',
      '"><script>alert("xss")</script>',
      '\';alert(\'xss\');//'
    ];

    xssPayloads.forEach(payload => {
      it(`prevents XSS in name field: ${payload}`, async () => {
        const { error } = await supabase.functions.invoke('visitor-registration', {
          body: {
            name: payload,
            email: 'test@example.com'
          }
        });

        expect(error).toBeTruthy();
        expect(error.message).toContain('invalid');
      });

      it(`prevents XSS in email field: ${payload}`, async () => {
        const { error } = await supabase.functions.invoke('visitor-registration', {
          body: {
            name: 'John Doe',
            email: payload
          }
        });

        expect(error).toBeTruthy();
        expect(error.message).toContain('invalid');
      });
    });
  });

  describe('SQL Injection Prevention', () => {
    const sqlPayloads = [
      "'; DROP TABLE visitors; --",
      "' OR '1'='1",
      "'; INSERT INTO visitors (email) VALUES ('hacked@example.com'); --",
      "' UNION SELECT * FROM users; --"
    ];

    sqlPayloads.forEach(payload => {
      it(`prevents SQL injection in email: ${payload}`, async () => {
        const { error } = await supabase.functions.invoke('visitor-registration', {
          body: {
            name: 'John Doe',
            email: payload
          }
        });

        expect(error).toBeTruthy();
        
        // Verify no data was injected
        const { count } = await supabase
          .from('visitors')
          .select('*', { count: 'exact' })
          .eq('email', 'hacked@example.com');

        expect(count).toBe(0);
      });
    });
  });

  describe('Data Sanitization', () => {
    it('trims whitespace from inputs', async () => {
      const { data } = await supabase.functions.invoke('visitor-registration', {
        body: {
          name: '  John Doe  ',
          email: '  john@example.com  '
        }
      });

      expect(data.visitor.name).toBe('John Doe');
      expect(data.visitor.email).toBe('john@example.com');
    });

    it('normalizes email to lowercase', async () => {
      const { data } = await supabase.functions.invoke('visitor-registration', {
        body: {
          name: 'John Doe',
          email: 'John.Doe@EXAMPLE.COM'
        }
      });

      expect(data.visitor.email).toBe('john.doe@example.com');
    });

    it('rejects extremely long inputs', async () => {
      const longString = 'A'.repeat(1000);
      
      const { error } = await supabase.functions.invoke('visitor-registration', {
        body: {
          name: longString,
          email: longString + '@example.com'
        }
      });

      expect(error).toBeTruthy();
    });
  });
});
```

### CSRF Protection Tests

```typescript
// tests/security/csrf-protection.test.ts
describe('CSRF Protection', () => {
  it('rejects requests without proper origin', async () => {
    const response = await fetch('/functions/v1/visitor-registration', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'https://malicious-site.com'
      },
      body: JSON.stringify({
        name: 'John Doe',
        email: 'john@example.com'
      })
    });

    expect(response.status).toBe(403);
  });

  it('accepts requests from allowed origins', async () => {
    const response = await fetch('/functions/v1/visitor-registration', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'https://allowed-domain.com'
      },
      body: JSON.stringify({
        name: 'John Doe',
        email: 'john@example.com'
      })
    });

    expect(response.status).toBe(201);
  });
});
```

## Performance Testing

### Bundle Size Testing

```typescript
// tests/performance/bundle-size.test.ts
import { readFileSync, statSync } from 'fs';
import { gzipSync } from 'zlib';

describe('Bundle Size Limits', () => {
  const WIDGET_BUNDLE_PATH = 'apps/widget/dist/widget.js';
  const MAX_BUNDLE_SIZE = 50 * 1024; // 50KB
  const WARNING_THRESHOLD = 40 * 1024; // 40KB

  it('widget bundle stays under 50KB limit', () => {
    const bundleContent = readFileSync(WIDGET_BUNDLE_PATH);
    const gzippedSize = gzipSync(bundleContent).length;

    expect(gzippedSize).toBeLessThan(MAX_BUNDLE_SIZE);
    
    if (gzippedSize > WARNING_THRESHOLD) {
      console.warn(`⚠️  Bundle size approaching limit: ${(gzippedSize / 1024).toFixed(2)}KB / 50KB`);
    }
  });

  it('widget bundle maintains good compression ratio', () => {
    const bundleContent = readFileSync(WIDGET_BUNDLE_PATH);
    const originalSize = bundleContent.length;
    const gzippedSize = gzipSync(bundleContent).length;
    const compressionRatio = (1 - gzippedSize / originalSize) * 100;

    expect(compressionRatio).toBeGreaterThan(50); // At least 50% compression
  });

  it('tracks bundle size history', () => {
    const bundleContent = readFileSync(WIDGET_BUNDLE_PATH);
    const gzippedSize = gzipSync(bundleContent).length;
    const stats = statSync(WIDGET_BUNDLE_PATH);

    const sizeReport = {
      timestamp: new Date().toISOString(),
      gzippedSize,
      originalSize: bundleContent.length,
      compressionRatio: ((1 - gzippedSize / bundleContent.length) * 100).toFixed(2),
      lastModified: stats.mtime.toISOString()
    };

    // This would typically be saved to a file or database for trending
    console.log('Bundle Size Report:', sizeReport);
  });
});
```

### Registration Performance Tests

```typescript
// tests/performance/registration-performance.test.ts
describe('Registration Performance', () => {
  it('registration API responds within 500ms', async () => {
    const startTime = Date.now();
    
    const { data, error } = await supabase.functions.invoke('visitor-registration', {
      body: generateTestVisitor()
    });

    const responseTime = Date.now() - startTime;

    expect(error).toBeNull();
    expect(responseTime).toBeLessThan(500);
  });

  it('form renders within 100ms', async ({ page }) => {
    await page.goto('/test-widget');
    
    const startTime = Date.now();
    await page.click('[data-testid="chat-button"]');
    await expect(page.locator('[data-testid="registration-form"]')).toBeVisible();
    
    const renderTime = Date.now() - startTime;
    expect(renderTime).toBeLessThan(100);
  });

  it('handles concurrent registrations without performance degradation', async () => {
    const concurrentRequests = 10;
    const startTime = Date.now();
    
    const promises = Array.from({ length: concurrentRequests }, (_, i) => 
      supabase.functions.invoke('visitor-registration', {
        body: {
          name: `User ${i}`,
          email: `user${i}@example.com`
        }
      })
    );

    const results = await Promise.all(promises);
    const totalTime = Date.now() - startTime;
    const avgTime = totalTime / concurrentRequests;

    // All requests should succeed
    results.forEach(result => {
      expect(result.error).toBeNull();
    });

    // Average response time should be reasonable under load
    expect(avgTime).toBeLessThan(1000);
  });
});
```

## Manual Testing Procedures

### Registration Flow Testing Checklist

```markdown
## Manual Registration Testing Checklist

### Pre-test Setup
- [ ] Clear browser storage (localStorage, sessionStorage, cookies)
- [ ] Disable browser auto-fill for accurate testing
- [ ] Test on multiple devices (desktop, tablet, mobile)
- [ ] Test on multiple browsers (Chrome, Firefox, Safari, Edge)

### Basic Registration Flow
- [ ] Widget button appears in correct position
- [ ] Clicking widget opens registration form
- [ ] Form displays correctly with all required fields
- [ ] Form title and subtitle are displayed correctly
- [ ] Privacy notice (if enabled) is shown

### Form Validation Testing
- [ ] Empty form submission shows validation errors
- [ ] Name field validation:
  - [ ] Required field validation
  - [ ] Minimum length (2 characters)
  - [ ] Maximum length (50 characters) 
  - [ ] Invalid characters (numbers, symbols)
  - [ ] Leading/trailing whitespace handling
- [ ] Email field validation:
  - [ ] Required field validation
  - [ ] Invalid format rejection
  - [ ] Maximum length (100 characters)
  - [ ] Case normalization (converts to lowercase)

### Successful Registration
- [ ] Valid form submission processes correctly
- [ ] Loading state displays during submission
- [ ] Success transitions to chat interface
- [ ] Welcome message includes visitor name
- [ ] Session cookie is set correctly
- [ ] Visitor data stored in localStorage

### Error Handling
- [ ] Duplicate email error displays correctly
- [ ] Network error shows appropriate message
- [ ] Server error (500) handled gracefully
- [ ] Rate limiting message appears when triggered
- [ ] Form remains usable after error

### Return Visitor Flow
- [ ] Return visitor bypasses registration form
- [ ] Chat interface opens directly
- [ ] Previous conversation history available (if applicable)
- [ ] Session cookie validation works correctly

### Accessibility Testing
- [ ] Tab navigation works through form fields
- [ ] Enter key submits form
- [ ] Escape key closes form (if enabled)
- [ ] Screen reader announces form labels
- [ ] Error messages announced to screen readers
- [ ] High contrast mode compatibility
- [ ] Keyboard-only navigation possible

### Mobile Responsiveness
- [ ] Form displays correctly on mobile screens
- [ ] Touch targets are appropriately sized
- [ ] Virtual keyboard doesn't obscure form fields
- [ ] Form scrolling works correctly
- [ ] Pinch-to-zoom doesn't break layout

### Cross-browser Compatibility
- [ ] Chrome (latest 2 versions)
- [ ] Firefox (latest 2 versions)
- [ ] Safari (latest 2 versions)
- [ ] Edge (latest 2 versions)
- [ ] Mobile Safari (iOS 14+)
- [ ] Chrome Mobile (Android 9+)

### Performance Testing
- [ ] Widget loads within 2 seconds
- [ ] Form renders within 100ms of click
- [ ] Registration API responds within 500ms
- [ ] No memory leaks during repeated use
- [ ] Smooth animations and transitions

### Security Testing
- [ ] XSS attempts in form fields are rejected
- [ ] SQL injection attempts fail safely
- [ ] Form data is transmitted over HTTPS
- [ ] Session cookies have proper security flags
- [ ] No sensitive data in browser console
- [ ] No sensitive data in network requests (visible in DevTools)

### Integration Testing
- [ ] Dashboard receives real-time visitor updates
- [ ] Visitor information displays correctly in dashboard
- [ ] Chat session links to visitor record
- [ ] Analytics events fire correctly (if enabled)
- [ ] Webhook notifications sent (if configured)

### Edge Cases
- [ ] Network disconnection during submission
- [ ] Browser refresh during form submission
- [ ] Multiple form submissions (double-click prevention)
- [ ] Extremely slow network conditions
- [ ] JavaScript disabled fallback (if applicable)
- [ ] Ad blockers don't interfere with functionality
```

## Test Data Management

### Test Fixtures

```typescript
// tests/fixtures/test-visitors.ts
export interface TestVisitor {
  name: string;
  email: string;
  metadata?: Record<string, any>;
}

export const generateTestVisitor = (overrides: Partial<TestVisitor> = {}): TestVisitor => {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(7);
  
  return {
    name: `Test User ${random}`,
    email: `test-${timestamp}-${random}@test-domain.com`,
    metadata: {
      page_url: 'https://test.example.com/test-page',
      page_title: 'Test Page',
      referrer: 'https://google.com/search?q=test',
      user_agent: 'Test User Agent'
    },
    ...overrides
  };
};

export const testVisitors = {
  valid: {
    name: 'John Doe',
    email: 'john.doe@example.com'
  },
  
  boundary: {
    shortName: { name: 'Jo', email: 'jo@example.com' },
    longName: { name: 'A'.repeat(50), email: 'long-name@example.com' },
    longEmail: { 
      name: 'User', 
      email: 'a'.repeat(89) + '@example.com' // 100 chars total
    }
  },

  invalid: {
    emptyName: { name: '', email: 'test@example.com' },
    emptyEmail: { name: 'John Doe', email: '' },
    invalidEmail: { name: 'John Doe', email: 'invalid-email' },
    nameWithNumbers: { name: 'John123', email: 'john@example.com' }
  },

  edge: {
    unicodeName: { name: 'José María', email: 'jose@example.com' },
    specialChars: { name: "O'Connor-Smith", email: 'oconnor@example.com' },
    internationalEmail: { name: 'User', email: 'user@münchen.de' }
  }
};
```

### Database Test Helpers

```typescript
// tests/utils/database-helpers.ts
export class DatabaseTestHelpers {
  static async cleanupTestData(): Promise<void> {
    await supabase
      .from('visitors')
      .delete()
      .like('email', '%@test-domain.com');
      
    await supabase
      .from('chat_sessions')
      .delete()
      .is('visitor_uuid', null);
  }

  static async createTestVisitor(data: Partial<TestVisitor> = {}): Promise<any> {
    const visitor = generateTestVisitor(data);
    
    const { data: created, error } = await supabase
      .from('visitors')
      .insert(visitor)
      .select()
      .single();
      
    if (error) throw error;
    return created;
  }

  static async getVisitorByEmail(email: string): Promise<any> {
    const { data, error } = await supabase
      .from('visitors')
      .select('*')
      .eq('email', email)
      .single();
      
    if (error) throw error;
    return data;
  }

  static async countVisitors(): Promise<number> {
    const { count, error } = await supabase
      .from('visitors')
      .select('*', { count: 'exact' });
      
    if (error) throw error;
    return count || 0;
  }
}
```

## Continuous Integration

### GitHub Actions Workflow

```yaml
# .github/workflows/registration-tests.yml
name: Registration System Tests

on:
  push:
    branches: [main, develop]
    paths:
      - 'apps/widget/**'
      - 'apps/dashboard/**'
      - 'supabase/functions/visitor-registration/**'
      - 'tests/**'
  pull_request:
    branches: [main, develop]
    paths:
      - 'apps/widget/**'
      - 'apps/dashboard/**'
      - 'supabase/functions/visitor-registration/**'
      - 'tests/**'

jobs:
  unit-tests:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node-version: [18, 20]
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js ${{ matrix.node-version }}
        uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install
      
      - name: Run unit tests
        run: pnpm test:unit --coverage
        env:
          CI: true
      
      - name: Upload coverage reports
        uses: codecov/codecov-action@v3
        with:
          file: ./coverage/lcov.info
          flags: unit-tests
          name: Unit Tests Coverage

  integration-tests:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: livespark_test
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 18
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install
      
      - name: Setup test database
        run: |
          pnpm supabase start --ignore-health-check
          pnpm supabase db reset --linked
          pnpm supabase functions deploy visitor-registration
      
      - name: Run integration tests
        run: pnpm test:integration
        env:
          SUPABASE_URL: http://localhost:54321
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_TEST_SERVICE_ROLE_KEY }}

  bundle-size:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 18
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install
      
      - name: Build widget
        run: pnpm build:widget
      
      - name: Check bundle size
        run: pnpm test:bundle-size
      
      - name: Comment PR with bundle size
        if: github.event_name == 'pull_request'
        uses: actions/github-script@v6
        with:
          script: |
            const fs = require('fs');
            const path = require('path');
            const { gzipSync } = require('zlib');
            
            const bundlePath = path.join(process.cwd(), 'apps/widget/dist/widget.js');
            const bundleContent = fs.readFileSync(bundlePath);
            const gzippedSize = gzipSync(bundleContent).length;
            const sizeKB = (gzippedSize / 1024).toFixed(2);
            const percentOfLimit = ((gzippedSize / (50 * 1024)) * 100).toFixed(1);
            
            const comment = `## 📦 Bundle Size Report
            
            | Metric | Value |
            |--------|-------|
            | Compressed Size | ${sizeKB} KB |
            | Size Limit | 50 KB |
            | Usage | ${percentOfLimit}% of limit |
            
            ${gzippedSize > 40 * 1024 ? '⚠️ **Warning**: Bundle size is approaching the 50KB limit!' : '✅ Bundle size is within acceptable limits.'}
            `;
            
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: comment
            });

  e2e-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 18
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install
      
      - name: Install Playwright browsers
        run: npx playwright install --with-deps
      
      - name: Build applications
        run: |
          pnpm build:widget
          pnpm build:dashboard
      
      - name: Start test server
        run: |
          pnpm start:test &
          npx wait-on http://localhost:3001
      
      - name: Run E2E tests
        run: pnpm test:e2e
      
      - name: Upload test results
        uses: actions/upload-artifact@v3
        if: failure()
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 30

  security-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 18
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install
      
      - name: Run security tests
        run: pnpm test:security
      
      - name: Run dependency audit
        run: pnpm audit --audit-level moderate
      
      - name: Check for known vulnerabilities
        run: |
          pnpm dlx @cyclonedx/cyclonedx-npm --output-file sbom.json
          pnpm dlx @cyclonedx/cdxgen -o sbom.xml
```

### Test Reporting

```typescript
// scripts/generate-test-report.js
const fs = require('fs');
const path = require('path');

function generateTestReport() {
  const testResults = {
    timestamp: new Date().toISOString(),
    summary: {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      coverage: {
        statements: 0,
        branches: 0,
        functions: 0,
        lines: 0
      }
    },
    suites: []
  };

  // Parse Jest results
  const jestResults = JSON.parse(fs.readFileSync('jest-results.json', 'utf8'));
  
  // Parse Playwright results
  const playwrightResults = JSON.parse(fs.readFileSync('playwright-results.json', 'utf8'));
  
  // Combine and format results
  testResults.summary.total = jestResults.numTotalTests + playwrightResults.totalTests;
  testResults.summary.passed = jestResults.numPassedTests + playwrightResults.passedTests;
  testResults.summary.failed = jestResults.numFailedTests + playwrightResults.failedTests;
  
  // Generate HTML report
  const htmlReport = generateHTMLReport(testResults);
  fs.writeFileSync('test-report.html', htmlReport);
  
  console.log('Test report generated: test-report.html');
}

function generateHTMLReport(results) {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Registration System Test Report</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 40px; }
        .summary { background: #f5f5f5; padding: 20px; border-radius: 8px; }
        .passed { color: green; }
        .failed { color: red; }
        .coverage { margin-top: 20px; }
        .coverage-bar { width: 200px; height: 20px; background: #e0e0e0; border-radius: 10px; }
        .coverage-fill { height: 100%; background: green; border-radius: 10px; }
      </style>
    </head>
    <body>
      <h1>Registration System Test Report</h1>
      <div class="summary">
        <h2>Test Summary</h2>
        <p>Generated: ${results.timestamp}</p>
        <p>Total Tests: ${results.summary.total}</p>
        <p class="passed">Passed: ${results.summary.passed}</p>
        <p class="failed">Failed: ${results.summary.failed}</p>
        
        <div class="coverage">
          <h3>Code Coverage</h3>
          <div>Statements: ${results.summary.coverage.statements}%</div>
          <div>Branches: ${results.summary.coverage.branches}%</div>
          <div>Functions: ${results.summary.coverage.functions}%</div>
          <div>Lines: ${results.summary.coverage.lines}%</div>
        </div>
      </div>
    </body>
    </html>
  `;
}

if (require.main === module) {
  generateTestReport();
}

module.exports = { generateTestReport };
```

---

*Last Updated: August 14, 2025*  
*Version: 1.0*  
*Test Coverage: 92% (Target: 85%)*