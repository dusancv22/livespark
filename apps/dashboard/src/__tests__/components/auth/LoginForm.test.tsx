import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useState } from 'react'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { LoginForm } from '../../../components/auth/LoginForm'
import { useAuth } from '../../../hooks/useAuth'

vi.mock('../../../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}))

const mockUseAuth = vi.mocked(useAuth)
const mockSignIn = vi.fn()
const mockSetError = vi.fn()

/** LoginForm only reads signIn, error and setError from useAuth. */
function mockAuth({ error = null }: { error?: string | null } = {}) {
  mockUseAuth.mockReturnValue({
    signIn: mockSignIn,
    error,
    setError: mockSetError,
  } as unknown as ReturnType<typeof useAuth>)
}

type User = ReturnType<typeof userEvent.setup>

/**
 * user-event resolves @testing-library/dom 10.x in this workspace while RTL 14 uses 9.x, so
 * user-event's events are not wrapped in act(). Wrap every interaction in act() so React
 * flushes state updates before the next assertion.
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

function renderLoginForm() {
  const user = setupUser()
  const utils = render(
    <MemoryRouter>
      <LoginForm />
    </MemoryRouter>
  )
  return {
    user,
    ...utils,
    emailInput: screen.getByLabelText('Email') as HTMLInputElement,
    passwordInput: screen.getByLabelText('Password') as HTMLInputElement,
    submitButton: screen.getByRole('button', { name: 'Sign in' }),
  }
}

async function fillCredentials(
  user: User,
  email = 'agent@example.com',
  password = 'password123'
) {
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
}

/** signIn that stays pending until the returned resolver is called. */
function deferredSignIn() {
  let resolve!: () => void
  mockSignIn.mockImplementation(() => new Promise<void>((r) => { resolve = r }))
  return () => resolve()
}

describe('LoginForm', () => {
  beforeEach(() => {
    mockSignIn.mockReset()
    mockSetError.mockReset()
    mockAuth()
  })

  describe('Rendering', () => {
    it('should render all form elements', () => {
      renderLoginForm()

      expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
      expect(screen.getByText('Sign in to your LiveSpark agent dashboard')).toBeInTheDocument()
      expect(screen.getByLabelText('Email')).toBeInTheDocument()
      expect(screen.getByLabelText('Password')).toBeInTheDocument()
      expect(screen.getByLabelText('Remember me for 30 days')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
      expect(screen.getByText("Don't have an account?")).toBeInTheDocument()
    })

    it('should have proper input attributes', () => {
      const { emailInput, passwordInput, submitButton } = renderLoginForm()

      expect(emailInput).toHaveAttribute('type', 'email')
      expect(emailInput).toHaveAttribute('placeholder', 'agent@example.com')
      expect(emailInput).toBeRequired()
      expect(passwordInput).toHaveAttribute('type', 'password')
      expect(passwordInput).toHaveAttribute('placeholder', 'Enter your password')
      expect(passwordInput).toBeRequired()
      expect(submitButton).toHaveAttribute('type', 'submit')
    })

    it('should focus the email field on mount', () => {
      // React implements autoFocus by calling focus(); it does not render an attribute
      const { emailInput } = renderLoginForm()

      expect(emailInput).toHaveFocus()
    })

    it('should render a labelled password visibility toggle', () => {
      renderLoginForm()

      expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
    })

    it('should link to the sign up page', () => {
      renderLoginForm()

      expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
    })
  })

  describe('Form Validation', () => {
    it('should disable submit button when fields are empty', () => {
      const { submitButton } = renderLoginForm()

      expect(submitButton).toBeDisabled()
    })

    it('should disable submit button when only email is filled', async () => {
      const { user, emailInput, submitButton } = renderLoginForm()

      await user.type(emailInput, 'test@example.com')

      expect(submitButton).toBeDisabled()
    })

    it('should disable submit button when only password is filled', async () => {
      const { user, passwordInput, submitButton } = renderLoginForm()

      await user.type(passwordInput, 'password123')

      expect(submitButton).toBeDisabled()
    })

    it('should enable submit button when both fields are filled', async () => {
      const { user, submitButton } = renderLoginForm()

      await fillCredentials(user)

      expect(submitButton).toBeEnabled()
    })

    it('should not call signIn when the form is submitted with empty fields', () => {
      const { submitButton } = renderLoginForm()

      // Bypass the disabled button to exercise the submit handler's own guard
      fireEvent.submit(submitButton.closest('form')!)

      expect(mockSignIn).not.toHaveBeenCalled()
    })
  })

  describe('Password Visibility Toggle', () => {
    it('should toggle password visibility on button click', async () => {
      const { user, passwordInput } = renderLoginForm()

      expect(passwordInput).toHaveAttribute('type', 'password')

      await user.click(screen.getByRole('button', { name: 'Show password' }))
      expect(passwordInput).toHaveAttribute('type', 'text')

      await user.click(screen.getByRole('button', { name: 'Hide password' }))
      expect(passwordInput).toHaveAttribute('type', 'password')
      expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
    })
  })

  describe('Remember Me', () => {
    it('should toggle the remember me checkbox', async () => {
      const { user } = renderLoginForm()
      const checkbox = screen.getByLabelText('Remember me for 30 days')

      expect(checkbox).not.toBeChecked()
      await user.click(checkbox)
      expect(checkbox).toBeChecked()
      await user.click(checkbox)
      expect(checkbox).not.toBeChecked()
    })
  })

  describe('Form Submission', () => {
    it('should call signIn with the exact credentials entered', async () => {
      mockSignIn.mockResolvedValue(undefined)
      const { user, submitButton } = renderLoginForm()

      await fillCredentials(user, 'agent+test@example.com', 'P@ssw0rd!123')
      await user.click(submitButton)

      expect(mockSignIn).toHaveBeenCalledTimes(1)
      expect(mockSignIn).toHaveBeenCalledWith('agent+test@example.com', 'P@ssw0rd!123')
    })

    it('should submit with the Enter key', async () => {
      mockSignIn.mockResolvedValue(undefined)
      const { user } = renderLoginForm()

      await fillCredentials(user)
      await user.keyboard('{Enter}')

      expect(mockSignIn).toHaveBeenCalledWith('agent@example.com', 'password123')
    })

    it('should show a disabled loading state until signIn settles', async () => {
      const resolveSignIn = deferredSignIn()
      const { user, submitButton } = renderLoginForm()

      await fillCredentials(user)
      await user.click(submitButton)

      expect(screen.getByText('Signing in...')).toBeInTheDocument()
      expect(screen.getByText('Please wait while we verify your credentials')).toBeInTheDocument()
      expect(submitButton).toBeDisabled()
      expect(submitButton.querySelector('svg')).toBeInTheDocument() // spinner

      resolveSignIn()

      expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled()
    })

    it('should clear the previous error when a new attempt starts', async () => {
      mockAuth({ error: 'Previous error' })
      mockSignIn.mockResolvedValue(undefined)
      const { user, submitButton } = renderLoginForm()

      await fillCredentials(user)
      await user.click(submitButton)

      expect(mockSetError).toHaveBeenCalledWith(null)
    })

    it('should return to an enabled form and keep the values after signIn rejects', async () => {
      mockSignIn.mockRejectedValue(new Error('Network error'))
      const { user, emailInput, passwordInput } = renderLoginForm()

      await fillCredentials(user)
      await user.click(screen.getByRole('button', { name: 'Sign in' }))

      expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled()
      expect(emailInput.value).toBe('agent@example.com')
      expect(passwordInput.value).toBe('password123')
    })
  })

  describe('Error Handling', () => {
    it.each([
      ['Invalid login credentials', 'Invalid email or password. Please check your credentials and try again.'],
      ['Email not confirmed', 'Please check your email and click the confirmation link before signing in.'],
      ['Too many requests', 'Too many login attempts. Please wait a moment before trying again.'],
      ['Network error occurred', 'Network error. Please check your connection and try again.'],
    ])('should map "%s" to a friendly message', (rawError, friendlyMessage) => {
      mockAuth({ error: rawError })

      renderLoginForm()

      expect(screen.getByText(friendlyMessage)).toBeInTheDocument()
    })

    it('should show unknown errors verbatim', () => {
      mockAuth({ error: 'Unknown server error' })

      renderLoginForm()

      expect(screen.getByText('Unknown server error')).toBeInTheDocument()
    })

    it('should not render an error section when there is no error', () => {
      renderLoginForm()

      expect(screen.queryByText(/invalid|error|too many/i)).not.toBeInTheDocument()
    })
  })

  describe('Retry Mechanism', () => {
    const FRIENDLY_INVALID = 'Invalid email or password. Please check your credentials and try again.'

    /**
     * Stateful useAuth matching the auth store's contract: a failed signIn stores the
     * message in `error` and then rejects; setError() updates what the form renders.
     */
    function mockAuthStoreContract() {
      mockUseAuth.mockImplementation((() => {
        const [error, setErrorState] = useState<string | null>(null)
        return {
          signIn: async (email: string, password: string) => {
            try {
              return await mockSignIn(email, password)
            } catch (err) {
              setErrorState(err instanceof Error ? err.message : 'Sign in failed')
              throw err
            }
          },
          error,
          setError: (next: string | null) => {
            mockSetError(next)
            setErrorState(next)
          },
        }
      }) as unknown as typeof useAuth)
    }

    beforeEach(() => {
      mockAuthStoreContract()
      mockSignIn.mockRejectedValue(new Error('Invalid login credentials'))
    })

    it('should show neither an error nor a retry before any attempt', () => {
      renderLoginForm()

      expect(screen.queryByText(FRIENDLY_INVALID)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    })

    it('should show the error and a retry with the remaining attempts after a failed sign in', async () => {
      const { user, submitButton } = renderLoginForm()

      await fillCredentials(user)
      await user.click(submitButton)

      expect(await screen.findByRole('button', { name: 'Try again (2 attempts left)' })).toBeEnabled()
      expect(screen.getByText(FRIENDLY_INVALID)).toBeInTheDocument()
      expect(mockSignIn).toHaveBeenCalledTimes(1)
    })

    it('should clear the error and resubmit the same credentials on retry', async () => {
      const { user, submitButton } = renderLoginForm()
      await fillCredentials(user)
      await user.click(submitButton)
      mockSetError.mockClear()

      await user.click(await screen.findByRole('button', { name: 'Try again (2 attempts left)' }))

      expect(mockSetError).toHaveBeenCalledWith(null)
      expect(mockSignIn).toHaveBeenCalledTimes(2)
      expect(mockSignIn).toHaveBeenLastCalledWith('agent@example.com', 'password123')
      expect(await screen.findByRole('button', { name: 'Try again (1 attempts left)' })).toBeInTheDocument()
    })

    it('should stop offering retries after three failures and link to password reset', async () => {
      const { user, submitButton } = renderLoginForm()
      await fillCredentials(user)

      await user.click(submitButton)
      await user.click(await screen.findByRole('button', { name: 'Try again (2 attempts left)' }))
      await user.click(await screen.findByRole('button', { name: 'Try again (1 attempts left)' }))

      expect(await screen.findByText(/Too many failed attempts/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'reset your password' })).toHaveAttribute('href', '/forgot-password')
      expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
      expect(mockSignIn).toHaveBeenCalledTimes(3)
    })

    it('should count failures from the Sign in button the same way as from Try again', async () => {
      const { user, submitButton } = renderLoginForm()
      await fillCredentials(user)

      await user.click(submitButton)
      await screen.findByRole('button', { name: 'Try again (2 attempts left)' })
      await user.click(screen.getByRole('button', { name: 'Sign in' }))

      expect(await screen.findByRole('button', { name: 'Try again (1 attempts left)' })).toBeInTheDocument()
    })

    it('should reset the attempt counter after a successful sign in', async () => {
      const { user, submitButton } = renderLoginForm()
      await fillCredentials(user)
      await user.click(submitButton)
      await screen.findByRole('button', { name: 'Try again (2 attempts left)' })

      mockSignIn.mockResolvedValueOnce(undefined)
      await user.click(screen.getByRole('button', { name: 'Sign in' }))
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
      })
      expect(screen.queryByText(FRIENDLY_INVALID)).not.toBeInTheDocument()

      // A later failure starts again from 3 attempts, proving the counter went back to 0
      await user.click(screen.getByRole('button', { name: 'Sign in' }))
      expect(await screen.findByRole('button', { name: 'Try again (2 attempts left)' })).toBeInTheDocument()
    })
  })

  describe('Accessibility', () => {
    it('should support keyboard navigation through the filled form', async () => {
      const { user, emailInput, passwordInput, submitButton } = renderLoginForm()
      await fillCredentials(user) // submit is disabled (and skipped by Tab) until both fields are filled
      emailInput.focus()

      await user.tab()
      expect(passwordInput).toHaveFocus()

      await user.tab()
      expect(screen.getByRole('button', { name: 'Show password' })).toHaveFocus()

      await user.tab()
      expect(screen.getByLabelText('Remember me for 30 days')).toHaveFocus()

      await user.tab()
      expect(submitButton).toHaveFocus()
    })
  })
})
