import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { SignupForm } from '../../../components/auth/SignupForm'

/**
 * Stateful stand-in for useAuth: like the real auth store, setError() updates the
 * `error` the form renders, so validation messages are asserted as the user sees them.
 * signUp follows the store's contract too: on failure it stores the message, then rethrows.
 */
const authMock = vi.hoisted(() => ({
  signUp: vi.fn(),
  setError: vi.fn(),
  initialError: null as string | null,
}))

vi.mock('../../../hooks/useAuth', async () => {
  const { useState } = await import('react')
  return {
    useAuth: () => {
      const [error, setErrorState] = useState<string | null>(authMock.initialError)
      return {
        signUp: async (...args: unknown[]) => {
          try {
            return await authMock.signUp(...args)
          } catch (err) {
            setErrorState(err instanceof Error ? err.message : 'Sign up failed')
            throw err
          }
        },
        error,
        setError: (next: string | null) => {
          authMock.setError(next)
          setErrorState(next)
        },
      }
    },
  }
})

type User = ReturnType<typeof userEvent.setup>

const STRONG_PASSWORD = 'StrongPassword123!'

/**
 * user-event resolves @testing-library/dom 10.x in this workspace while RTL 14 uses 9.x, so
 * user-event's events are not wrapped in act(). SignupForm derives validation state in
 * useEffect, so wrap every interaction in act() to flush updates and effects deterministically.
 */
function setupUser(): User {
  const user = userEvent.setup({ delay: null })
  return new Proxy(user, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver)
      return typeof value === 'function'
        ? (...args: unknown[]) => act(() => value.apply(target, args))
        : value
    },
  })
}

function renderSignupForm() {
  const user = setupUser()
  const utils = render(
    <MemoryRouter>
      <SignupForm />
    </MemoryRouter>
  )
  return { user, ...utils }
}

/** The four numbered progress circles at the top of the form. */
function getProgressSteps(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>('div.w-8.h-8.rounded-full'))
}

/** Submits the form directly, bypassing the (deliberately) disabled Continue button. */
function submitForm() {
  fireEvent.submit(screen.getByRole('button', { name: /continue|create account/i }).closest('form')!)
}

async function completeStep1(user: User, name = 'John Doe', email = 'john@example.com') {
  await user.type(screen.getByLabelText('Full Name *'), name)
  await user.type(screen.getByLabelText('Email Address *'), email)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
}

async function completeStep2(user: User, password = STRONG_PASSWORD) {
  await user.type(screen.getByLabelText('Password *'), password)
  await user.type(screen.getByLabelText('Confirm Password *'), password)
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
}

describe('SignupForm', () => {
  beforeEach(() => {
    authMock.signUp.mockReset()
    authMock.setError.mockReset()
    authMock.initialError = null
  })

  describe('Initial Rendering', () => {
    it('should render step 1 (basic information) initially', () => {
      renderSignupForm()

      expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument()
      expect(screen.getByText('Get started with your LiveSpark agent dashboard')).toBeInTheDocument()
      expect(screen.getByLabelText('Full Name *')).toBeInTheDocument()
      expect(screen.getByLabelText('Email Address *')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    })

    it('should render progress indicators with the first step active', () => {
      const { container } = renderSignupForm()
      const steps = getProgressSteps(container)

      expect(steps).toHaveLength(4)
      expect(steps[0]).toHaveClass('bg-primary', 'text-primary-foreground')
      expect(steps[1]).toHaveClass('bg-muted', 'text-muted-foreground')
      expect(steps[2]).toHaveClass('bg-muted', 'text-muted-foreground')
      expect(steps[3]).toHaveClass('bg-muted', 'text-muted-foreground')
    })

    it('should mark step 1 fields as required and focus the name field', () => {
      renderSignupForm()

      const fullNameInput = screen.getByLabelText('Full Name *')
      const emailInput = screen.getByLabelText('Email Address *')

      expect(fullNameInput).toBeRequired()
      // React implements autoFocus by calling focus(); it does not render an attribute
      expect(fullNameInput).toHaveFocus()
      expect(emailInput).toBeRequired()
      expect(emailInput).toHaveAttribute('type', 'email')
    })
  })

  describe('Step 1: Basic Information', () => {
    it('should advance to step 2 with valid data', async () => {
      const { user } = renderSignupForm()

      await completeStep1(user)

      expect(screen.getByLabelText('Password *')).toBeInTheDocument()
      expect(screen.getByLabelText('Confirm Password *')).toBeInTheDocument()
      expect(authMock.setError).toHaveBeenLastCalledWith(null)
    })

    it('should show inline email validation feedback', async () => {
      const { user } = renderSignupForm()
      const emailInput = screen.getByLabelText('Email Address *')

      await user.type(emailInput, 'invalid-email')
      expect(screen.getByText('Please enter a valid email address')).toBeInTheDocument()

      await user.clear(emailInput)
      await user.type(emailInput, 'john@example.com')
      expect(screen.getByText('Valid email address')).toBeInTheDocument()
    })

    it('should refuse to advance with empty fields', () => {
      renderSignupForm()

      expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
      submitForm()

      expect(screen.getByText('Please fill in all required fields')).toBeInTheDocument()
      expect(screen.getByLabelText('Full Name *')).toBeInTheDocument() // still on step 1
    })

    it('should refuse to advance with an invalid email', async () => {
      const { user } = renderSignupForm()

      await user.type(screen.getByLabelText('Full Name *'), 'John Doe')
      await user.type(screen.getByLabelText('Email Address *'), 'invalid-email')
      submitForm()

      expect(authMock.setError).toHaveBeenCalledWith('Please enter a valid email address')
      // inline feedback plus the form-level error banner
      expect(screen.getAllByText('Please enter a valid email address')).toHaveLength(2)
      expect(screen.getByLabelText('Full Name *')).toBeInTheDocument()
    })

    it('should enable Continue only with a name and a valid email', async () => {
      const { user } = renderSignupForm()
      const emailInput = screen.getByLabelText('Email Address *')
      const continueButton = screen.getByRole('button', { name: 'Continue' })

      expect(continueButton).toBeDisabled()

      await user.type(screen.getByLabelText('Full Name *'), 'John Doe')
      expect(continueButton).toBeDisabled()

      await user.type(emailInput, 'invalid')
      expect(continueButton).toBeDisabled()

      await user.clear(emailInput)
      await user.type(emailInput, 'john@example.com')
      expect(continueButton).toBeEnabled()
    })
  })

  describe('Step 2: Password & Security', () => {
    let user: User

    beforeEach(async () => {
      ;({ user } = renderSignupForm())
      await completeStep1(user)
    })

    it('should render password fields, terms checkbox and navigation', () => {
      expect(screen.getByLabelText('Password *')).toBeInTheDocument()
      expect(screen.getByLabelText('Confirm Password *')).toBeInTheDocument()
      expect(screen.getByLabelText(/I accept the Terms of Service and Privacy Policy/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    })

    it('should show password strength feedback', async () => {
      const passwordInput = screen.getByLabelText('Password *')

      await user.type(passwordInput, 'weak')
      expect(screen.getByText('Weak')).toBeInTheDocument()

      await user.clear(passwordInput)
      await user.type(passwordInput, STRONG_PASSWORD)
      expect(screen.getByText('Strong')).toBeInTheDocument()
    })

    it('should show individual password criteria', async () => {
      await user.type(screen.getByLabelText('Password *'), 'Pass123!')

      expect(screen.getByText('8+ characters')).toBeInTheDocument()
      expect(screen.getByText('Uppercase letter')).toBeInTheDocument()
      expect(screen.getByText('Lowercase letter')).toBeInTheDocument()
      expect(screen.getByText('Number')).toBeInTheDocument()
    })

    it('should toggle password and confirmation visibility independently', async () => {
      const passwordInput = screen.getByLabelText('Password *')
      const confirmInput = screen.getByLabelText('Confirm Password *')

      await user.click(screen.getByRole('button', { name: 'Show password' }))
      expect(passwordInput).toHaveAttribute('type', 'text')
      expect(confirmInput).toHaveAttribute('type', 'password')
      expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Show password confirmation' }))
      expect(confirmInput).toHaveAttribute('type', 'text')
    })

    it('should give live feedback on password confirmation', async () => {
      const passwordInput = screen.getByLabelText('Password *')
      const confirmInput = screen.getByLabelText('Confirm Password *')

      await user.type(passwordInput, 'Password123!')
      await user.type(confirmInput, 'Different123!')
      expect(screen.getByText('Passwords do not match')).toBeInTheDocument()

      await user.clear(confirmInput)
      await user.type(confirmInput, 'Password123!')
      expect(screen.getByText('Passwords match')).toBeInTheDocument()
    })

    it('should refuse to advance when passwords do not match', async () => {
      await user.type(screen.getByLabelText('Password *'), STRONG_PASSWORD)
      await user.type(screen.getByLabelText('Confirm Password *'), 'Different123!')
      await user.click(screen.getByRole('checkbox'))

      expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
      submitForm()

      expect(authMock.setError).toHaveBeenCalledWith('Passwords do not match')
      expect(screen.getByLabelText('Password *')).toBeInTheDocument() // still on step 2
    })

    it('should require terms acceptance', async () => {
      await user.type(screen.getByLabelText('Password *'), STRONG_PASSWORD)
      await user.type(screen.getByLabelText('Confirm Password *'), STRONG_PASSWORD)

      expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
      submitForm()

      expect(screen.getByText('Please accept the Terms of Service to continue')).toBeInTheDocument()
      expect(screen.queryByText('Review your information')).not.toBeInTheDocument()
    })

    it('should refuse a short, weak password with the length message first', async () => {
      // 'weak' is 4 characters and meets 1 of 5 criteria; the length rule is checked first
      await user.type(screen.getByLabelText('Password *'), 'weak')
      await user.type(screen.getByLabelText('Confirm Password *'), 'weak')
      await user.click(screen.getByRole('checkbox'))

      expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
      submitForm()

      expect(screen.getByText('Password must be at least 8 characters long.')).toBeInTheDocument()
      expect(screen.queryByText('Password is too weak. Please follow the strength requirements.')).not.toBeInTheDocument()
      expect(screen.queryByText('Review your information')).not.toBeInTheDocument()
    })

    it('should refuse an 8+ character password that meets fewer than 3 criteria', async () => {
      // 'abcdefgh': length + lowercase = 2 of 5
      await user.type(screen.getByLabelText('Password *'), 'abcdefgh')
      await user.type(screen.getByLabelText('Confirm Password *'), 'abcdefgh')
      await user.click(screen.getByRole('checkbox'))

      expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
      submitForm()

      expect(screen.getByText('Password is too weak. Please follow the strength requirements.')).toBeInTheDocument()
      expect(screen.queryByText('Review your information')).not.toBeInTheDocument()
    })

    it("should refuse 'Ab1!' with the length message even though it meets 4 of 5 criteria", async () => {
      await user.type(screen.getByLabelText('Password *'), 'Ab1!')
      await user.type(screen.getByLabelText('Confirm Password *'), 'Ab1!')
      await user.click(screen.getByRole('checkbox'))

      // The score (4) keeps Continue enabled, so a user can click it and reach the length rule
      const continueButton = screen.getByRole('button', { name: 'Continue' })
      expect(continueButton).toBeEnabled()
      await user.click(continueButton)

      expect(authMock.setError).toHaveBeenLastCalledWith('Password must be at least 8 characters long.')
      expect(screen.getByText('Password must be at least 8 characters long.')).toBeInTheDocument()
      expect(screen.getByLabelText('Password *')).toBeInTheDocument() // still on step 2
      expect(screen.queryByText('Review your information')).not.toBeInTheDocument()
      expect(authMock.signUp).not.toHaveBeenCalled()
    })

    it('should advance to step 3 with valid data', async () => {
      await completeStep2(user)

      expect(screen.getByText('Review your information')).toBeInTheDocument()
    })

    it('should go back to step 1 with the entered values kept', async () => {
      await user.click(screen.getByRole('button', { name: 'Back' }))

      expect(screen.getByLabelText('Full Name *')).toHaveValue('John Doe')
      expect(screen.getByLabelText('Email Address *')).toHaveValue('john@example.com')
    })

    it('should link to the terms of service and privacy policy in a new tab', () => {
      const termsLink = screen.getByRole('link', { name: 'Terms of Service' })
      const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' })

      expect(termsLink).toHaveAttribute('href', '/terms')
      expect(termsLink).toHaveAttribute('target', '_blank')
      expect(privacyLink).toHaveAttribute('href', '/privacy')
      expect(privacyLink).toHaveAttribute('target', '_blank')
    })
  })

  describe('Step 3: Review', () => {
    let user: User

    beforeEach(async () => {
      ;({ user } = renderSignupForm())
      await completeStep1(user)
      await completeStep2(user)
    })

    it('should display the entered information with the password masked', () => {
      expect(screen.getByText('Review your information')).toBeInTheDocument()
      expect(screen.getByText('John Doe')).toBeInTheDocument()
      expect(screen.getByText('john@example.com')).toBeInTheDocument()
      expect(screen.getByText(/\(Strong\)/)).toHaveTextContent('•'.repeat(STRONG_PASSWORD.length))
      expect(screen.queryByText(new RegExp(STRONG_PASSWORD))).not.toBeInTheDocument()
    })

    it('should show the create account button', () => {
      expect(screen.getByRole('button', { name: 'Create Account' })).toBeInTheDocument()
    })

    it('should not create the account before Create Account is clicked', () => {
      expect(authMock.signUp).not.toHaveBeenCalled()
    })

    it('should allow going back to step 2', async () => {
      await user.click(screen.getByRole('button', { name: 'Back' }))

      expect(screen.getByLabelText('Password *')).toBeInTheDocument()
    })

    it('should create the account with email, password and name', async () => {
      authMock.signUp.mockResolvedValue(undefined)

      await user.click(screen.getByRole('button', { name: 'Create Account' }))

      expect(authMock.signUp).toHaveBeenCalledTimes(1)
      expect(authMock.signUp).toHaveBeenCalledWith('john@example.com', STRONG_PASSWORD, 'John Doe')
    })

    it('should show a disabled loading state during account creation', async () => {
      let resolveSignUp!: () => void
      authMock.signUp.mockImplementation(() => new Promise<void>((resolve) => { resolveSignUp = resolve }))
      const createButton = screen.getByRole('button', { name: 'Create Account' })

      await user.click(createButton)

      expect(screen.getByText('Creating account...')).toBeInTheDocument()
      expect(createButton).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()

      resolveSignUp()

      expect(await screen.findByText('Account Created!')).toBeInTheDocument()
    })
  })

  describe('Step 4: Success', () => {
    let container: HTMLElement

    beforeEach(async () => {
      const rendered = renderSignupForm()
      container = rendered.container
      await completeStep1(rendered.user)
      await completeStep2(rendered.user)
      authMock.signUp.mockResolvedValue(undefined)
      await rendered.user.click(screen.getByRole('button', { name: 'Create Account' }))
      await screen.findByText('Account Created!')
    })

    it('should display the success message with the email address', () => {
      expect(screen.getByText('Account Created!')).toBeInTheDocument()
      expect(screen.getByText(/We've sent a confirmation email to/)).toBeInTheDocument()
      expect(screen.getByText('john@example.com')).toBeInTheDocument()
      expect(
        screen.getByText('Account created! Please check your email to confirm your account.')
      ).toBeInTheDocument()
    })

    it('should link to sign in', () => {
      expect(screen.getByRole('link', { name: 'Go to Sign In' })).toHaveAttribute('href', '/login')
    })

    it('should mark the first three steps as complete', () => {
      const steps = getProgressSteps(container)

      expect(steps[0]).toHaveClass('bg-green-500', 'text-white')
      expect(steps[1]).toHaveClass('bg-green-500', 'text-white')
      expect(steps[2]).toHaveClass('bg-green-500', 'text-white')
    })
  })

  describe('Error Handling', () => {
    it('should display signup errors from the auth store', () => {
      authMock.initialError = 'Email already exists'

      renderSignupForm()

      expect(screen.getByText('Email already exists')).toBeInTheDocument()
    })

    it('should show a failed sign up error, return to the password step and never claim success', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const { user } = renderSignupForm()
      await completeStep1(user)
      await completeStep2(user)
      authMock.signUp.mockRejectedValue(new Error('User already registered'))

      await user.click(screen.getByRole('button', { name: 'Create Account' }))

      expect(await screen.findByLabelText('Password *')).toBeInTheDocument()
      expect(screen.getByText('User already registered')).toBeInTheDocument()
      expect(screen.queryByText('Account Created!')).not.toBeInTheDocument()
      expect(screen.queryByText(/Account created!/)).not.toBeInTheDocument()
      // Entered values are kept so the user can fix and retry
      expect(screen.getByLabelText('Password *')).toHaveValue(STRONG_PASSWORD)
      expect(screen.getByRole('checkbox')).toBeChecked()
      vi.mocked(console.error).mockRestore()
    })

    it('should clear the validation error once the step is completed', async () => {
      const { user } = renderSignupForm()

      submitForm()
      expect(screen.getByText('Please fill in all required fields')).toBeInTheDocument()

      await completeStep1(user)

      expect(authMock.setError).toHaveBeenLastCalledWith(null)
      expect(screen.queryByText('Please fill in all required fields')).not.toBeInTheDocument()
    })

    it('should clear the error when going back a step', async () => {
      const { user } = renderSignupForm()
      await completeStep1(user)
      submitForm()
      expect(screen.getByText('Please fill in all password fields')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Back' }))

      expect(screen.queryByText('Please fill in all password fields')).not.toBeInTheDocument()
    })
  })

  describe('Progress Indicators', () => {
    it('should mark completed steps as done', async () => {
      const { user, container } = renderSignupForm()

      await completeStep1(user)

      const steps = getProgressSteps(container)
      expect(steps[0]).toHaveClass('bg-green-500', 'text-white')
      expect(steps[1]).toHaveClass('bg-primary')
    })
  })

  describe('Form Validation Edge Cases', () => {
    it('should accept special characters in names', async () => {
      const { user } = renderSignupForm()
      const fullNameInput = screen.getByLabelText('Full Name *')

      await user.type(fullNameInput, "O'Connor-Smith")

      expect(fullNameInput).toHaveValue("O'Connor-Smith")
    })

    it('should accept international email domains', async () => {
      const { user } = renderSignupForm()

      await user.type(screen.getByLabelText('Email Address *'), 'user@münchen.de')

      expect(screen.getByText('Valid email address')).toBeInTheDocument()
    })

    it('should accept very long input values', async () => {
      const { user } = renderSignupForm()
      const longName = 'A'.repeat(100)
      const fullNameInput = screen.getByLabelText('Full Name *')

      await user.type(fullNameInput, longName)

      expect(fullNameInput).toHaveValue(longName)
    })
  })

  describe('Accessibility', () => {
    it('should describe step 1 fields with aria-describedby', () => {
      renderSignupForm()

      expect(screen.getByLabelText('Full Name *')).toHaveAttribute('aria-describedby', 'fullname-description')
      expect(screen.getByLabelText('Email Address *')).toHaveAttribute('aria-describedby', 'email-validation')
    })

    it('should support keyboard-only completion of step 1', async () => {
      const { user } = renderSignupForm()
      const fullNameInput = screen.getByLabelText('Full Name *')
      const emailInput = screen.getByLabelText('Email Address *')

      expect(fullNameInput).toHaveFocus() // autoFocus
      await user.keyboard('John Doe')

      await user.tab()
      expect(emailInput).toHaveFocus()
      await user.keyboard('john@example.com')

      // Continue is disabled (so skipped by Tab) until step 1 is valid
      await user.tab()
      expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus()

      await user.keyboard('{Enter}')
      await waitFor(() => expect(screen.getByLabelText('Password *')).toBeInTheDocument())
    })
  })

  describe('Navigation Links', () => {
    it('should link to sign in', () => {
      renderSignupForm()

      expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    })
  })
})
