import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, AlertCircle, CheckCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, Card } from '../components/ui';
import growinchLogo from '../assets/growinch-logo.png';
import api from '../services/api';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [touched, setTouched] = useState(false);

  const isEmailValid = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const validateEmail = () => {
    if (!email) {
      setEmailError('Please enter your email address');
      return false;
    }
    if (!isEmailValid) {
      setEmailError('Please enter a valid email address');
      return false;
    }
    setEmailError('');
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setTouched(true);

    if (!validateEmail()) {
      return;
    }

    setIsLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setIsSubmitted(true);
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to send reset email. Please try again.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-50/30 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <img src={growinchLogo} alt="GrowInch" className="h-14 mx-auto mb-5 object-contain" />
          </div>

          <Card padding="lg" className="shadow-xl backdrop-blur-sm text-center">
            <div className="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-8 h-8 text-success" />
            </div>
            <h2 className="text-xl font-semibold text-secondary mb-2">Check your email</h2>
            <p className="text-secondary-500 mb-6">
              If an account exists for <strong>{email}</strong>, you will receive
              password reset instructions shortly. Please check your inbox.
            </p>
            <p className="text-sm text-secondary-400 mb-6">
              Didn't receive an email? Check your spam folder, verify your email address, or try again.
            </p>
            <div className="space-y-3">
              <Button
                onClick={() => setIsSubmitted(false)}
                variant="outline"
                className="w-full"
              >
                Try a different email
              </Button>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 text-primary font-medium hover:text-primary-dark transition-colors"
              >
                <ArrowLeft size={16} />
                Back to sign in
              </Link>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-50/30 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        {/* Logo & Header */}
        <div className="text-center mb-8">
          <img src={growinchLogo} alt="GrowInch" className="h-14 mx-auto mb-5 object-contain" />
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-secondary">
            Forgot Password?
          </h1>
          <p className="text-secondary-500 mt-2">
            Enter your email and we'll send you reset instructions
          </p>
        </div>

        {/* Form Card */}
        <Card padding="lg" className="shadow-xl backdrop-blur-sm">
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email Field */}
            <div>
              <label htmlFor="email" className="label">
                Email Address
              </label>
              <div className="relative">
                <Mail size={18} className={`absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10 ${touched && emailError ? 'text-danger' : 'text-secondary-400'}`} />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                    if (touched) {
                      setEmailError(e.target.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.target.value) ? 'Please enter a valid email address' : '');
                    }
                  }}
                  onBlur={() => {
                    setTouched(true);
                    validateEmail();
                  }}
                  className={`input pl-11 ${touched && emailError ? 'border-danger focus:ring-danger/20' : ''}`}
                  placeholder="you@example.com"
                  autoComplete="email"
                  aria-invalid={touched && !!emailError}
                  aria-describedby={touched && emailError ? 'email-error' : undefined}
                />
              </div>
              {touched && emailError && (
                <p id="email-error" className="mt-1.5 text-sm text-danger flex items-center gap-1.5">
                  <AlertCircle size={14} className="flex-shrink-0" />
                  {emailError}
                </p>
              )}
            </div>

            {/* Error Message */}
            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3.5 bg-danger-light border border-danger/20 rounded-lg text-danger text-sm flex items-start gap-2.5 animate-fade-in"
              >
                <AlertCircle size={18} className="flex-shrink-0 mt-0.5" aria-hidden="true" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* Submit Button */}
            <Button
              type="submit"
              loading={isLoading}
              loadingText="Sending..."
              disabled={!email}
              className="w-full h-12 text-base"
            >
              Send Reset Instructions
            </Button>
          </form>

          {/* Back to Login */}
          <div className="mt-6 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-primary font-medium hover:text-primary-dark transition-colors"
            >
              <ArrowLeft size={16} />
              Back to sign in
            </Link>
          </div>
        </Card>

        {/* Footer */}
        <p className="text-center text-xs text-secondary-400 mt-8">
          GrowInch &copy; {new Date().getFullYear()}
        </p>
      </div>
    </div>
  );
};

export default ForgotPassword;
