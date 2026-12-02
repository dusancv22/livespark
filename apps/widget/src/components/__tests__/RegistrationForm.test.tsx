/**
 * @fileoverview Comprehensive tests for RegistrationForm component
 * Tests all aspects of the registration form including validation, submission, and accessibility
 *
 * Determinism notes:
 * - The form focuses the name input 100ms after mounting. `renderForm` waits for that before a
 *   test starts typing; otherwise the focus jump can land in the middle of typing the email and
 *   send the remaining keystrokes into the name field.
 * - Inline validation runs 300ms after a field changes (debounced). Tests about the rules
 *   themselves submit the form instead, which validates immediately; only the tests about
 *   inline feedback wait for the debounce (with findBy/waitFor).
 * - Each test gets its own userEvent instance, with no artificial delay between keystrokes.
 */

import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, fireEvent, waitFor, act } from '../../__tests__/utils/render';
import { RegistrationForm } from '../RegistrationForm';
import {
  mockRegistrationData,
  invalidRegistrationData
} from '../../../../../test/fixtures/mock-data';

type SubmitHandler = (data: { name: string; email: string }) => Promise<void>;
type FormProps = Partial<Parameters<typeof RegistrationForm>[0]>;

// A genuinely 100-character address (mockRegistrationData.maximum.email is 102 characters)
const MAX_LENGTH_EMAIL = 'a'.repeat(88) + '@example.com';

describe('RegistrationForm', () => {
  let mockOnSubmit: Mock<Parameters<SubmitHandler>, ReturnType<SubmitHandler>>;
  let mockOnCancel: Mock<[], void>;
  let user: ReturnType<typeof userEvent.setup>;

  const getNameInput = () => screen.getByLabelText(/^Name/) as HTMLInputElement;
  const getEmailInput = () => screen.getByLabelText(/^Email/) as HTMLInputElement;
  const getSubmitButton = () =>
    screen.getByRole('button', { name: /Please fill all fields|Start Chat|Starting Chat/ });
  const getNameError = () => screen.queryByText(/^Name /, { selector: '[role="alert"]' });

  /** Renders the form and waits until its auto-focus has moved to the name input. */
  const renderForm = async (props: FormProps = {}) => {
    const result = render(<RegistrationForm onSubmit={mockOnSubmit} {...props} />);
    if (!props.loading) {
      await waitFor(() => expect(getNameInput()).toHaveFocus());
    }
    return result;
  };

  /** Clears a field, types a new value and moves focus away so it counts as touched. */
  const replaceValue = async (input: HTMLInputElement, value: string) => {
    await user.clear(input);
    if (value) await user.type(input, value);
    await user.tab();
  };

  /** Submits the form even while the submit button is disabled; validation runs immediately. */
  const submitForm = () => fireEvent.submit(screen.getByRole('form'));

  const fillForm = async (name = mockRegistrationData.valid.name, email = mockRegistrationData.valid.email) => {
    await user.type(getNameInput(), name);
    await user.type(getEmailInput(), email);
  };

  beforeEach(() => {
    mockOnSubmit = vi.fn<Parameters<SubmitHandler>, ReturnType<SubmitHandler>>().mockResolvedValue(undefined);
    mockOnCancel = vi.fn<[], void>();
    user = userEvent.setup({ delay: null });
  });

  describe('Component Rendering', () => {
    it('should render all required form elements', async () => {
      await renderForm();

      // Check for main heading
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Start Your Chat');

      // Check for description text
      expect(screen.getByText(/We'd like to know who we're helping today/)).toBeInTheDocument();

      // Check for form fields
      expect(getNameInput()).toBeInTheDocument();
      expect(getEmailInput()).toBeInTheDocument();

      // The submit button asks for input until both fields are valid
      const submitButton = getSubmitButton();
      expect(submitButton).toHaveAttribute('type', 'submit');
      expect(submitButton).toHaveTextContent('Please fill all fields');
      expect(submitButton).toBeDisabled();
    });

    it('should render with custom className', async () => {
      const customClass = 'custom-registration-form';
      const { container } = await renderForm({ className: customClass });

      expect(container.firstChild).toHaveClass(customClass);
    });

    it('should render cancel button when onCancel is provided', async () => {
      await renderForm({ onCancel: mockOnCancel });

      expect(screen.getByRole('button', { name: /Cancel/ })).toBeInTheDocument();
    });

    it('should not render cancel button when onCancel is not provided', async () => {
      await renderForm();

      expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument();
    });

    it('should show loading state correctly', async () => {
      await renderForm({ loading: true });

      const submitButton = screen.getByRole('button', { name: /Starting Chat.../ });
      expect(submitButton).toBeDisabled();
      // Loading spinner (a decorative element without an ARIA role)
      expect(submitButton.querySelector('.animate-spin')).toBeInTheDocument();
    });

    it('should display error message when provided', async () => {
      const errorMessage = 'Registration failed. Please try again.';
      await renderForm({ error: errorMessage });

      expect(screen.getByRole('alert')).toHaveTextContent(errorMessage);
    });
  });

  describe('Form Validation', () => {
    it('should validate required fields', async () => {
      await renderForm();

      const submitButton = getSubmitButton();
      expect(submitButton).toHaveTextContent('Please fill all fields');
      expect(submitButton).toBeDisabled();

      // Leaving both fields empty reports both as required (inline, after the debounce)
      await user.tab(); // name -> email
      await user.tab(); // email -> next element

      expect(await screen.findByText('Name is required')).toBeInTheDocument();
      expect(await screen.findByText('Email is required')).toBeInTheDocument();
    });

    it('should validate name field requirements', async () => {
      await renderForm();
      await user.type(getEmailInput(), mockRegistrationData.valid.email);

      const nameInput = getNameInput();

      // Test empty name
      submitForm();
      expect(await screen.findByText('Name is required')).toBeInTheDocument();

      // Test short name
      await replaceValue(nameInput, 'J');
      submitForm();
      expect(await screen.findByText('Name must be at least 2 characters')).toBeInTheDocument();

      // Test long name: the input itself stops at 50 characters, so the 51st is never accepted
      expect(nameInput).toHaveAttribute('maxLength', '50');
      await replaceValue(nameInput, 'A'.repeat(51));
      expect(nameInput.value).toBe('A'.repeat(50));
      submitForm();
      await waitFor(() => expect(mockOnSubmit).toHaveBeenCalledTimes(1));
      expect(mockOnSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'A'.repeat(50) }));
      expect(getNameError()).not.toBeInTheDocument();

      // Test invalid characters
      await replaceValue(nameInput, 'John123');
      submitForm();
      expect(await screen.findByText(/Name can only contain letters/)).toBeInTheDocument();
      expect(mockOnSubmit).toHaveBeenCalledTimes(1);
    });

    it('should validate email field requirements', async () => {
      await renderForm();
      await user.type(getNameInput(), mockRegistrationData.valid.name);

      const emailInput = getEmailInput();

      // Test empty email
      submitForm();
      expect(await screen.findByText('Email is required')).toBeInTheDocument();

      // Test invalid email formats
      for (const invalidEmail of [
        invalidRegistrationData.invalidEmail.email,
        invalidRegistrationData.missingAtSign.email,
        invalidRegistrationData.missingDomain.email,
      ]) {
        await replaceValue(emailInput, invalidEmail);
        submitForm();
        expect(await screen.findByText('Please enter a valid email address')).toBeInTheDocument();
      }

      // Test long email: the input itself stops at 100 characters
      expect(emailInput).toHaveAttribute('maxLength', '100');
      await replaceValue(emailInput, 'a'.repeat(95) + '@example.com');
      expect(emailInput.value).toHaveLength(100);

      expect(mockOnSubmit).not.toHaveBeenCalled();
    });

    it('should accept names with letters, spaces, hyphens and apostrophes', async () => {
      await renderForm();
      await user.type(getEmailInput(), mockRegistrationData.valid.email);

      const validNames = [
        'John Doe',
        'Mary-Jane Watson',
        "O'Connor",
        'Jean-Claude Van Damme',
      ];

      for (const [index, name] of validNames.entries()) {
        await replaceValue(getNameInput(), name);
        submitForm();

        await waitFor(() => expect(mockOnSubmit).toHaveBeenCalledTimes(index + 1));
        expect(mockOnSubmit).toHaveBeenLastCalledWith({
          name,
          email: mockRegistrationData.valid.email,
        });
        expect(getNameError()).not.toBeInTheDocument();
      }
    });

    // KNOWN BUG, skipped until the component is fixed: RegistrationForm.tsx:16 uses the
    // ASCII-only nameRegex /^[a-zA-Z\s\-']+$/, so names with accented letters are rejected
    // even though the error message says "letters" are allowed. Suggested fix:
    // /^[\p{L}\p{M}\s\-']+$/u.
    it('should accept names with accented letters', async () => {
      await renderForm();
      await user.type(getEmailInput(), mockRegistrationData.valid.email);

      const accentedNames = ['José María', "Marie-José O'Connor"];

      for (const [index, name] of accentedNames.entries()) {
        await replaceValue(getNameInput(), name);
        submitForm();

        await waitFor(() => expect(mockOnSubmit).toHaveBeenCalledTimes(index + 1));
        expect(mockOnSubmit).toHaveBeenLastCalledWith({
          name,
          email: mockRegistrationData.valid.email,
        });
      }
    });

    it('should enable submit button when form is valid', async () => {
      await renderForm();

      await fillForm();

      const submitButton = await screen.findByRole('button', { name: 'Start Chat' });
      expect(submitButton).toBeEnabled();
    });
  });

  describe('Form Submission', () => {
    it('should call onSubmit with trimmed and normalized data', async () => {
      await renderForm();

      // Use data with extra spaces and mixed case
      await fillForm(mockRegistrationData.withSpaces.name, mockRegistrationData.withMixedCase.email);
      await user.click(await screen.findByRole('button', { name: 'Start Chat' }));

      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith({
          name: mockRegistrationData.withSpaces.name.trim(),
          email: mockRegistrationData.withMixedCase.email.toLowerCase()
        });
      });
      expect(mockOnSubmit).toHaveBeenCalledTimes(1);
    });

    it('should not submit form with validation errors', async () => {
      await renderForm();

      // Fill with invalid data
      await fillForm(invalidRegistrationData.shortName.name, invalidRegistrationData.invalidEmail.email);

      // Force submission attempt (the submit button itself is disabled)
      submitForm();

      expect(await screen.findByText('Name must be at least 2 characters')).toBeInTheDocument();
      expect(await screen.findByText('Please enter a valid email address')).toBeInTheDocument();
      expect(mockOnSubmit).not.toHaveBeenCalled();
    });

    it('should handle submission errors gracefully', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockOnSubmit.mockRejectedValue(new Error('Network error'));

      await renderForm();

      await fillForm();
      await user.click(await screen.findByRole('button', { name: 'Start Chat' }));

      await waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('Registration failed:', expect.any(Error));
      });
      // The form stays usable for another attempt
      expect(getSubmitButton()).toBeEnabled();

      consoleSpy.mockRestore();
    });

    it('should focus name input after validation errors', async () => {
      await renderForm();

      const nameInput = getNameInput();
      const emailInput = getEmailInput();

      // Move focus away from the name input first
      await user.click(emailInput);
      expect(emailInput).toHaveFocus();

      // Submit empty form
      submitForm();

      await waitFor(() => {
        expect(nameInput).toHaveFocus();
      });
      expect(mockOnSubmit).not.toHaveBeenCalled();
    });
  });

  describe('User Interactions', () => {
    it('should handle cancel button click', async () => {
      await renderForm({ onCancel: mockOnCancel });

      await user.click(screen.getByRole('button', { name: /Cancel/ }));

      expect(mockOnCancel).toHaveBeenCalledTimes(1);
    });

    it('should disable form when loading', async () => {
      await renderForm({ loading: true, onCancel: mockOnCancel });

      expect(getNameInput()).toBeDisabled();
      expect(getEmailInput()).toBeDisabled();
      expect(getSubmitButton()).toBeDisabled();
      expect(screen.getByRole('button', { name: /Cancel/ })).toBeDisabled();
    });

    it('should auto-focus name input on mount', () => {
      vi.useFakeTimers();
      try {
        render(<RegistrationForm onSubmit={mockOnSubmit} />);
        const nameInput = getNameInput();
        expect(nameInput).not.toHaveFocus();

        // Focus is applied after a 100ms delay
        act(() => {
          vi.advanceTimersByTime(100);
        });

        expect(nameInput).toHaveFocus();
      } finally {
        vi.useRealTimers();
      }
    });

    it('should update form data on input changes', async () => {
      await renderForm();

      const nameInput = getNameInput();
      const emailInput = getEmailInput();

      await user.type(nameInput, 'John');
      await user.type(emailInput, 'john@example.com');

      expect(nameInput.value).toBe('John');
      expect(emailInput.value).toBe('john@example.com');
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA attributes', async () => {
      await renderForm();

      const form = screen.getByRole('form');
      expect(form).toHaveAttribute('aria-labelledby', 'registration-title');

      expect(getNameInput()).toHaveAttribute('aria-invalid', 'false');
      expect(getEmailInput()).toHaveAttribute('aria-invalid', 'false');
    });

    it('should mark invalid fields with aria-invalid', async () => {
      await renderForm();

      const nameInput = getNameInput();

      await user.type(nameInput, 'J');
      await user.tab();

      await waitFor(() => {
        expect(nameInput).toHaveAttribute('aria-invalid', 'true');
      });
    });

    it('should announce validation errors with role="alert"', async () => {
      await renderForm();

      await user.tab(); // blur the empty name input

      const errorElement = await screen.findByText('Name is required');
      expect(errorElement).toHaveAttribute('role', 'alert');
    });

    it('should have proper autocomplete attributes', async () => {
      await renderForm();

      expect(getNameInput()).toHaveAttribute('autocomplete', 'given-name');
      expect(getEmailInput()).toHaveAttribute('autocomplete', 'email');
    });

    it('should have required field indicators', async () => {
      await renderForm();

      // Check for asterisk indicators
      const requiredIndicators = screen.getAllByText('*');
      expect(requiredIndicators).toHaveLength(2); // Name and email

      requiredIndicators.forEach(indicator => {
        expect(indicator).toHaveAttribute('aria-label', 'required');
      });
    });
  });

  describe('Keyboard Navigation', () => {
    it('should allow tab navigation between fields', async () => {
      await renderForm();

      const nameInput = getNameInput();
      const emailInput = getEmailInput();

      // The submit button is disabled (and so not focusable) until the form is valid
      await fillForm();
      const submitButton = await screen.findByRole('button', { name: 'Start Chat' });
      expect(submitButton).toBeEnabled();

      // Start from name input
      nameInput.focus();
      expect(nameInput).toHaveFocus();

      // Tab to email
      await user.tab();
      expect(emailInput).toHaveFocus();

      // Tab to submit button
      await user.tab();
      expect(submitButton).toHaveFocus();
    });

    it('should allow form submission with Enter key', async () => {
      await renderForm();

      await fillForm();
      await user.keyboard('[Enter]');

      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith({
          name: mockRegistrationData.valid.name,
          email: mockRegistrationData.valid.email.toLowerCase()
        });
      });
    });
  });

  describe('Dark Mode Support', () => {
    it('should apply dark mode classes correctly', async () => {
      // Note: This would require testing environment setup for dark mode
      // For now, we'll test that dark mode classes are present in the JSX
      await renderForm();

      const container = screen.getByRole('form').parentElement;
      expect(container?.className).toContain('dark:bg-gray-800');
    });
  });

  describe('Edge Cases', () => {
    it('should handle maximum length inputs correctly', async () => {
      await renderForm();

      const maxName = mockRegistrationData.maximum.name; // 50 characters
      expect(maxName).toHaveLength(50);
      expect(MAX_LENGTH_EMAIL).toHaveLength(100);

      // Test maximum valid lengths
      await fillForm(maxName, MAX_LENGTH_EMAIL);

      const submitButton = await screen.findByRole('button', { name: 'Start Chat' });
      expect(submitButton).toBeEnabled();

      await user.click(submitButton);

      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith({
          name: maxName,
          email: MAX_LENGTH_EMAIL.toLowerCase()
        });
      });
    });

    it('should handle special characters in name correctly', async () => {
      await renderForm();

      const specialName = "Mary-Jane O'Connor";
      await fillForm(specialName, mockRegistrationData.valid.email);

      // Should not show validation error for valid special characters
      submitForm();
      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith({
          name: specialName,
          email: mockRegistrationData.valid.email
        });
      });
      expect(getNameError()).not.toBeInTheDocument();
    });

    it('should handle rapid successive submissions', async () => {
      await renderForm({ loading: true });

      const submitButton = getSubmitButton();

      // Try to click multiple times while loading
      await user.click(submitButton);
      await user.click(submitButton);
      await user.click(submitButton);

      // Should not call onSubmit because button is disabled
      expect(mockOnSubmit).not.toHaveBeenCalled();
    });
  });
});
