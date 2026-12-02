import { useState, useRef, useEffect } from 'preact/hooks';
import type { FunctionComponent } from 'preact';

/**
 * Props interface for RegistrationForm component
 */
interface RegistrationFormProps {
  onSubmit: (data: { name: string; email: string }) => Promise<void>;
  onCancel?: () => void;
  loading?: boolean;
  error?: string;
  className?: string;
}

// Compact validation and styling constants
// Letters in any language (José, Zoë, Łukasz), plus spaces, hyphens and apostrophes
const nameRegex = /^[\p{L}\p{M}\s\-']+$/u;
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validate = (name: string, email: string) => {
  const errors: { name?: string; email?: string } = {};
  const n = name.trim();
  const e = email.trim();
  
  if (!n) errors.name = 'Name is required';
  else if (n.length < 2) errors.name = 'Name must be at least 2 characters';
  else if (n.length > 50) errors.name = 'Name cannot exceed 50 characters';
  else if (!nameRegex.test(n)) errors.name = 'Name can only contain letters, spaces, hyphens, and apostrophes';
  
  if (!e) errors.email = 'Email is required';
  else if (e.length > 100) errors.email = 'Email cannot exceed 100 characters';
  else if (!emailRegex.test(e)) errors.email = 'Please enter a valid email address';
  
  return errors;
};

/**
 * RegistrationForm Component - Optimized for minimal bundle size
 */
export const RegistrationForm: FunctionComponent<RegistrationFormProps> = ({
  onSubmit,
  onCancel,
  loading = false,
  error = null,
  className = ''
}) => {
  const [formData, setFormData] = useState({ name: '', email: '' });
  const [validationErrors, setValidationErrors] = useState<{ name?: string; email?: string }>({});
  const [touched, setTouched] = useState({ name: false, email: false });
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Auto-focus name input
  useEffect(() => {
    const timer = setTimeout(() => nameInputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);

  // Debounced validation
  useEffect(() => {
    const timer = setTimeout(() => {
      if (touched.name || touched.email) {
        setValidationErrors(validate(formData.name, formData.email));
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [formData, touched]);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setTouched({ name: true, email: true });
    
    const errors = validate(formData.name, formData.email);
    setValidationErrors(errors);
    
    if (Object.keys(errors).length === 0) {
      try {
        await onSubmit({
          name: formData.name.trim(),
          email: formData.email.trim().toLowerCase()
        });
      } catch (err) {
        console.error('Registration failed:', err);
      }
    } else {
      nameInputRef.current?.focus();
    }
  };

  const isValid = formData.name.trim().length >= 2 && 
                  emailRegex.test(formData.email.trim()) && 
                  Object.keys(validationErrors).length === 0;

  return (
    <div className={`flex-1 flex flex-col justify-center px-6 py-8 bg-white dark:bg-gray-800 ${className}`}>
      <form 
        onSubmit={handleSubmit}
        className="space-y-6 w-full max-w-sm mx-auto"
        noValidate
        role="form"
        aria-labelledby="registration-title"
      >
        <div>
          <h2 
            id="registration-title" 
            className="text-lg font-semibold text-gray-900 dark:text-gray-100 text-center mb-3"
          >
            Start Your Chat
          </h2>
          <p className="text-center text-gray-600 dark:text-gray-300 text-sm leading-relaxed mb-6">
            We'd like to know who we're helping today. Your information helps us provide better support.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="visitor-name" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            Name <span className="text-red-500" aria-label="required">*</span>
          </label>
          <input
            ref={nameInputRef}
            id="visitor-name"
            type="text"
            value={formData.name}
            onInput={(e) => setFormData(prev => ({ ...prev, name: (e.target as HTMLInputElement).value }))}
            onBlur={() => setTouched(prev => ({ ...prev, name: true }))}
            placeholder="Enter your name"
            className={`w-full px-3 py-2.5 text-sm border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none transition-colors duration-200 ${
              validationErrors.name ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20 bg-red-50 dark:bg-red-900/10' : 'border-gray-300 dark:border-gray-600'
            }`}
            aria-invalid={!!validationErrors.name}
            disabled={loading}
            autoComplete="given-name"
            maxLength={50}
          />
          {validationErrors.name && (
            <div className="text-red-600 dark:text-red-400 text-xs mt-1" role="alert">
              {validationErrors.name}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="visitor-email" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            Email <span className="text-red-500" aria-label="required">*</span>
          </label>
          <input
            id="visitor-email"
            type="email"
            value={formData.email}
            onInput={(e) => setFormData(prev => ({ ...prev, email: (e.target as HTMLInputElement).value }))}
            onBlur={() => setTouched(prev => ({ ...prev, email: true }))}
            placeholder="your@email.com"
            className={`w-full px-3 py-2.5 text-sm border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none transition-colors duration-200 ${
              validationErrors.email ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20 bg-red-50 dark:bg-red-900/10' : 'border-gray-300 dark:border-gray-600'
            }`}
            aria-invalid={!!validationErrors.email}
            disabled={loading}
            autoComplete="email"
            maxLength={100}
          />
          {validationErrors.email && (
            <div className="text-red-600 dark:text-red-400 text-xs mt-1" role="alert">
              {validationErrors.email}
            </div>
          )}
        </div>

        {error && (
          <div className="text-red-600 dark:text-red-400 text-xs text-center p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800" role="alert">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !isValid}
          className="w-full py-2.5 px-4 text-sm font-medium bg-blue-500 hover:bg-blue-600 text-white rounded-lg shadow-sm hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-200 flex items-center justify-center space-x-2"
        >
          {loading && (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          )}
          <span>{loading ? 'Starting Chat...' : !isValid ? 'Please fill all fields' : 'Start Chat'}</span>
        </button>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="w-full py-2 px-4 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 border border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500 rounded-lg transition-colors duration-200"
          >
            Cancel
          </button>
        )}
      </form>
    </div>
  );
};