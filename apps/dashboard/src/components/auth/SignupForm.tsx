import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { useAuth } from '../../hooks/useAuth'
import { Eye, EyeOff, Loader2, AlertCircle, CheckCircle2, Check, X } from 'lucide-react'

export function SignupForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [currentStep, setCurrentStep] = useState(1)
  const [emailValidation, setEmailValidation] = useState({ isValid: false, message: '' })
  const [passwordStrength, setPasswordStrength] = useState({
    score: 0,
    feedback: [] as string[],
    hasMinLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumbers: false,
    hasSpecialChars: false
  })
  const { signUp, error, setError } = useAuth()

  // Email validation
  useEffect(() => {
    if (email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      const isValid = emailRegex.test(email)
      setEmailValidation({
        isValid,
        message: isValid ? 'Valid email address' : 'Please enter a valid email address'
      })
    } else {
      setEmailValidation({ isValid: false, message: '' })
    }
  }, [email])

  // Password strength calculation
  useEffect(() => {
    if (password) {
      const hasMinLength = password.length >= 8
      const hasUppercase = /[A-Z]/.test(password)
      const hasLowercase = /[a-z]/.test(password)
      const hasNumbers = /\d/.test(password)
      const hasSpecialChars = /[!@#$%^&*(),.?":{}|<>]/.test(password)
      
      const criteria = [hasMinLength, hasUppercase, hasLowercase, hasNumbers, hasSpecialChars]
      const score = criteria.filter(Boolean).length
      
      const feedback: string[] = []
      if (!hasMinLength) feedback.push('At least 8 characters')
      if (!hasUppercase) feedback.push('One uppercase letter')
      if (!hasLowercase) feedback.push('One lowercase letter')
      if (!hasNumbers) feedback.push('One number')
      if (!hasSpecialChars) feedback.push('One special character')
      
      setPasswordStrength({
        score,
        feedback,
        hasMinLength,
        hasUppercase,
        hasLowercase,
        hasNumbers,
        hasSpecialChars
      })
    } else {
      setPasswordStrength({
        score: 0,
        feedback: [],
        hasMinLength: false,
        hasUppercase: false,
        hasLowercase: false,
        hasNumbers: false,
        hasSpecialChars: false
      })
    }
  }, [password])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // Step-by-step validation
    if (currentStep === 1) {
      if (!fullName || !email) {
        setError('Please fill in all required fields')
        return
      }
      if (!emailValidation.isValid) {
        setError('Please enter a valid email address')
        return
      }
      setCurrentStep(2)
      setError(null)
      return
    }
    
    if (currentStep === 2) {
      if (!password || !confirmPassword) {
        setError('Please fill in all password fields')
        return
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match')
        return
      }
      // The length rule is mandatory; the strength score alone let 'Ab1!' through
      if (!passwordStrength.hasMinLength) {
        setError('Password must be at least 8 characters long.')
        return
      }
      if (passwordStrength.score < 3) {
        setError('Password is too weak. Please follow the strength requirements.')
        return
      }
      if (!acceptTerms) {
        setError('Please accept the Terms of Service to continue')
        return
      }
      setCurrentStep(3)
      setError(null)
    }
    
    if (currentStep === 3) {
      setIsLoading(true)
      setError(null)
      setSuccessMessage('')

      try {
        await signUp(email, password, fullName)
        setSuccessMessage('Account created! Please check your email to confirm your account.')
        setCurrentStep(4)
      } catch (err) {
        setCurrentStep(2) // Go back to password step for retry
        console.error('Signup error in component:', err)
      } finally {
        setIsLoading(false)
      }
    }
  }

  const handlePrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1)
      setError(null)
    }
  }

  const getPasswordStrengthColor = (score: number) => {
    if (score < 2) return 'bg-red-500'
    if (score < 4) return 'bg-yellow-500'
    return 'bg-green-500'
  }

  const getPasswordStrengthText = (score: number) => {
    if (score < 2) return 'Weak'
    if (score < 4) return 'Medium'
    return 'Strong'
  }

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-bold">Create an account</h1>
        <p className="text-muted-foreground">
          Get started with your LiveSpark agent dashboard
        </p>
      </div>

      {/* Progress Steps */}
      <div className="flex items-center justify-center space-x-4 mb-6">
        {[1, 2, 3, 4].map((step) => (
          <div key={step} className="flex items-center">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
                step < currentStep
                  ? 'bg-green-500 text-white'
                  : step === currentStep
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {step < currentStep ? (
                <Check className="h-4 w-4" />
              ) : step === 4 && successMessage ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                step
              )}
            </div>
            {step < 4 && (
              <div
                className={`w-12 h-1 mx-2 rounded-full transition-colors ${
                  step < currentStep ? 'bg-green-500' : 'bg-muted'
                }`}
              />
            )}
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Step 1: Basic Information */}
        {currentStep === 1 && (
          <>
            <div className="space-y-2">
              <label htmlFor="fullName" className="text-sm font-medium">
                Full Name *
              </label>
              <Input
                id="fullName"
                type="text"
                placeholder="John Doe"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoFocus
                aria-describedby="fullname-description"
              />
              <p id="fullname-description" className="text-xs text-muted-foreground">
                Enter your full name as you'd like it to appear to customers
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium">
                Email Address *
              </label>
              <Input
                id="email"
                type="email"
                placeholder="agent@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className={email ? (emailValidation.isValid ? 'border-green-500' : 'border-red-500') : ''}
                aria-describedby="email-validation"
              />
              {email && (
                <p id="email-validation" className={`text-xs flex items-center gap-1 ${
                  emailValidation.isValid ? 'text-green-600' : 'text-red-600'
                }`}>
                  {emailValidation.isValid ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <X className="h-3 w-3" />
                  )}
                  {emailValidation.message}
                </p>
              )}
            </div>
          </>
        )}

        {/* Step 2: Password & Security */}
        {currentStep === 2 && (
          <>
            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium">
                Password *
              </label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Create a secure password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="pr-10"
                  aria-describedby="password-strength"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </div>
              
              {/* Password Strength Indicator */}
              {password && (
                <div id="password-strength" className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 bg-muted rounded-full h-2">
                      <div 
                        className={`h-full rounded-full transition-all duration-300 ${
                          getPasswordStrengthColor(passwordStrength.score)
                        }`}
                        style={{ width: `${(passwordStrength.score / 5) * 100}%` }}
                      />
                    </div>
                    <span className={`text-xs font-medium ${
                      passwordStrength.score < 2 ? 'text-red-600' : 
                      passwordStrength.score < 4 ? 'text-yellow-600' : 'text-green-600'
                    }`}>
                      {getPasswordStrengthText(passwordStrength.score)}
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    {[
                      { key: 'hasMinLength', text: '8+ characters' },
                      { key: 'hasUppercase', text: 'Uppercase letter' },
                      { key: 'hasLowercase', text: 'Lowercase letter' },
                      { key: 'hasNumbers', text: 'Number' },
                      { key: 'hasSpecialChars', text: 'Special character' }
                    ].slice(0, 4).map(({ key, text }) => (
                      <div key={key} className={`flex items-center gap-1 ${
                        passwordStrength[key as keyof typeof passwordStrength] ? 'text-green-600' : 'text-muted-foreground'
                      }`}>
                        {passwordStrength[key as keyof typeof passwordStrength] ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <X className="h-3 w-3" />
                        )}
                        {text}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="confirmPassword" className="text-sm font-medium">
                Confirm Password *
              </label>
              <div className="relative">
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Confirm your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  className={`pr-10 ${
                    confirmPassword && password && confirmPassword !== password 
                      ? 'border-red-500' 
                      : confirmPassword && password && confirmPassword === password 
                      ? 'border-green-500' 
                      : ''
                  }`}
                  aria-describedby="confirm-password-feedback"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </div>
              {confirmPassword && (
                <p id="confirm-password-feedback" className={`text-xs flex items-center gap-1 ${
                  password === confirmPassword ? 'text-green-600' : 'text-red-600'
                }`}>
                  {password === confirmPassword ? (
                    <><CheckCircle2 className="h-3 w-3" /> Passwords match</>
                  ) : (
                    <><X className="h-3 w-3" /> Passwords do not match</>
                  )}
                </p>
              )}
            </div>

            <div className="flex items-start space-x-2 pt-2">
              <input
                id="accept-terms"
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="h-4 w-4 mt-0.5 rounded border-gray-300 text-primary focus:ring-primary"
                required
              />
              <label htmlFor="accept-terms" className="text-sm leading-relaxed">
                I accept the{' '}
                <Link to="/terms" target="_blank" className="text-primary hover:underline">
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" target="_blank" className="text-primary hover:underline">
                  Privacy Policy
                </Link>
              </label>
            </div>
          </>
        )}

        {/* Step 3: Review */}
        {currentStep === 3 && (
          <div className="space-y-4 p-4 bg-muted/50 rounded-lg">
            <h3 className="font-medium">Review your information</h3>
            <div className="space-y-2 text-sm">
              <div><strong>Name:</strong> {fullName}</div>
              <div><strong>Email:</strong> {email}</div>
              <div><strong>Password:</strong> {'•'.repeat(password.length)} (Strong)</div>
            </div>
            <p className="text-xs text-muted-foreground">
              By creating an account, you'll be able to access the LiveSpark agent dashboard and start engaging with your website visitors.
            </p>
          </div>
        )}

        {/* Step 4: Success */}
        {currentStep === 4 && successMessage && (
          <div className="text-center space-y-4">
            <CheckCircle2 className="h-16 w-16 text-green-500 mx-auto" />
            <div className="space-y-2">
              <h3 className="text-lg font-medium text-green-700">Account Created!</h3>
              <p className="text-sm text-muted-foreground">
                We've sent a confirmation email to <strong>{email}</strong>.
                Please check your inbox and click the confirmation link to complete your registration.
              </p>
            </div>
          </div>
        )}

        {successMessage && (
          <div className="rounded-md bg-green-500/15 p-3 text-sm text-green-600">
            {successMessage}
          </div>
        )}

        {error && !successMessage && (
          <div className="rounded-md bg-destructive/15 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {currentStep < 4 && (
          <div className="flex gap-3">
            {currentStep > 1 && (
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={handlePrevStep}
                disabled={isLoading}
              >
                Back
              </Button>
            )}
            <Button
              type="submit"
              className="flex-1 transition-all duration-200"
              disabled={isLoading || (currentStep === 1 && (!email || !fullName || !emailValidation.isValid)) ||
                       (currentStep === 2 && (!password || !confirmPassword || password !== confirmPassword || passwordStrength.score < 3 || !acceptTerms))}
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating account...
                </>
              ) : currentStep === 3 ? (
                'Create Account'
              ) : (
                'Continue'
              )}
            </Button>
          </div>
        )}

        {currentStep === 4 && (
          <Button
            asChild
            className="w-full"
          >
            <Link to="/login">
              Go to Sign In
            </Link>
          </Button>
        )}
      </form>

      <div className="text-center text-sm">
        <span className="text-muted-foreground">Already have an account? </span>
        <Link to="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </div>
    </div>
  )
}