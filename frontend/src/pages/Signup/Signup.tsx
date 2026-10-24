import React, { useEffect, useState } from 'react';
import { useIonRouter } from '@ionic/react';
import './Signup.css';
import API, { apiError } from '../../services/api';
import { saveSession, routeForRedirect } from '../../utils/auth';
import { INDIAN_STATES } from '../../utils/constants';
import { useRedirectIfLoggedIn } from '../../hooks/useRedirectIfLoggedIn';


type Field = 'fullName' | 'email' | 'mobileNumber' | 'state' | 'district' | 'password' | 'confirmPassword';

interface SendOtpResponse { message: string; userId: string; devOtp?: string }
interface VerifyOtpResponse { token: string }
interface SignupResponse { token: string; user: { _id: string; name: string }; redirect?: string }

const SignUp: React.FC = () => {
  useRedirectIfLoggedIn();
  const router = useIonRouter();

  const [values, setValues] = useState<Record<Field, string>>({
    fullName: '', email: '', mobileNumber: '', state: '', district: '', password: '', confirmPassword: '',
  });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [otp, setOtp] = useState('');
  const [userId, setUserId] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [busy, setBusy] = useState<'' | 'send' | 'verify' | 'submit'>('');
  const [resendIn, setResendIn] = useState(0);
  const [message, setMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const validate = (field: Field, v: Record<Field, string> = values): string => {
    const value = v[field].trim();
    switch (field) {
      case 'fullName':
        if (!value) return 'Please enter your name';
        return value.length < 3 ? 'Name must be at least 3 characters' : '';
      case 'email':
        if (!value) return 'Email is needed for password recovery';
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : 'Enter a valid email address';
      case 'mobileNumber':
        return /^\d{10}$/.test(value) ? '' : 'Enter a valid 10-digit mobile number';
      case 'state':
        return value ? '' : 'Please select your state';
      case 'district':
        return value ? '' : 'Please enter your district';
      case 'password':
        return v.password.length >= 6 ? '' : 'Password must be at least 6 characters';
      case 'confirmPassword':
        if (!v.confirmPassword) return 'Please confirm your password';
        return v.confirmPassword === v.password ? '' : 'Passwords do not match';
      default:
        return '';
    }
  };

  const setField = (field: Field, value: string) => setValues((prev) => ({ ...prev, [field]: value }));
  const touch = (field: Field) => setTouched((prev) => ({ ...prev, [field]: true }));
  const errorFor = (field: Field) => (touched[field] ? validate(field) : '');

  const handleSendOtp = async () => {
    touch('mobileNumber');
    if (validate('mobileNumber')) return;

    try {
      setBusy('send');
      setMessage(null);
      const res = await API.post<SendOtpResponse>('/auth/send-otp', { phone: values.mobileNumber });
      setUserId(res.data.userId);
      setDevOtp(res.data.devOtp || '');
      setIsOtpSent(true);
      setResendIn(30);
      setMessage({ type: 'success', text: `OTP sent to +91 ${values.mobileNumber}` });
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Failed to send OTP') });
    } finally {
      setBusy('');
    }
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{4,6}$/.test(otp)) {
      setMessage({ type: 'error', text: 'Enter the OTP you received' });
      return;
    }
    try {
      setBusy('verify');
      await API.post<VerifyOtpResponse>('/auth/verify-otp', { userId, otp });
      setIsOtpVerified(true);
      setDevOtp('');
      setMessage({ type: 'success', text: 'Mobile number verified. Complete the remaining details.' });
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Invalid OTP') });
    } finally {
      setBusy('');
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const fields: Field[] = ['fullName', 'email', 'mobileNumber', 'state', 'district', 'password', 'confirmPassword'];
    setTouched(Object.fromEntries(fields.map((f) => [f, true])));

    const firstError = fields.map((f) => validate(f)).find(Boolean);
    if (firstError) {
      setMessage({ type: 'error', text: firstError });
      return;
    }
    if (!isOtpVerified) {
      setMessage({ type: 'error', text: 'Please verify your mobile number first' });
      return;
    }

    try {
      setBusy('submit');
      const res = await API.post<SignupResponse>('/auth/signup', {
        name: values.fullName.trim(),
        phone: values.mobileNumber,
        email: values.email.trim(),
        state: values.state,
        district: values.district.trim(),
        password: values.password,
      });
      saveSession(res.data.token, res.data.user);
      router.push(routeForRedirect(res.data.redirect), 'forward', 'replace');
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Signup failed') });
    } finally {
      setBusy('');
    }
  };

  const inputClass = (field: Field, base = 'field-input') => `${base} ${errorFor(field) ? 'has-error' : ''}`;

  const renderError = (field: Field) =>
    errorFor(field) ? <div className="error-bubble">{errorFor(field)}</div> : null;

  return (
    <div className="signup-page">
      <div className="signup-container">
        <div className="signup-header">
          <div className="logo-wrapper">
            <div className="logo-circle">
              <span className="logo-icon">🌾</span>
            </div>
          </div>
          <h1 className="page-title">Create Account</h1>
          <p className="page-subtitle">Join FarmAssist in 2 minutes</p>
        </div>

        <div className="signup-content">
          {message && <div className={`info-banner banner-${message.type}`}>{message.text}</div>}

          <form className="signup-form" onSubmit={handleSignUp} noValidate>
            <div className="form-field">
              <label className="field-label">Full Name <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">👤</span>
                <input
                  type="text"
                  className={inputClass('fullName')}
                  placeholder="Enter your full name"
                  value={values.fullName}
                  onChange={(e) => setField('fullName', e.target.value)}
                  onBlur={() => touch('fullName')}
                  autoComplete="name"
                />
              </div>
              {renderError('fullName')}
            </div>

            <div className="form-field">
              <label className="field-label">Email <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">📧</span>
                <input
                  type="email"
                  className={inputClass('email')}
                  placeholder="you@example.com"
                  value={values.email}
                  onChange={(e) => setField('email', e.target.value)}
                  onBlur={() => touch('email')}
                  autoComplete="email"
                />
              </div>
              {renderError('email')}
            </div>

            <div className="form-field">
              <label className="field-label">Mobile Number <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">📱</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  className={inputClass('mobileNumber')}
                  placeholder="10 digit mobile number"
                  value={values.mobileNumber}
                  onChange={(e) => setField('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  onBlur={() => touch('mobileNumber')}
                  maxLength={10}
                  disabled={isOtpVerified}
                />
              </div>
              {renderError('mobileNumber')}
            </div>

            {!isOtpVerified && (
              <>
                {isOtpSent && (
                  <div className="form-field">
                    <label className="field-label">Enter OTP <span className="asterisk">*</span></label>
                    <div className="input-container">
                      <span className="field-icon">🔢</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="field-input"
                        placeholder="6-digit OTP"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        maxLength={6}
                        autoComplete="one-time-code"
                      />
                    </div>
                    {devOtp && <div className="dev-otp-hint">Development mode — your OTP is <strong>{devOtp}</strong></div>}
                    <button
                      type="button"
                      className="verify-otp-button"
                      onClick={handleVerifyOtp}
                      disabled={busy === 'verify'}
                    >
                      {busy === 'verify' ? 'Verifying…' : 'Verify OTP'}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="otp-button"
                  onClick={handleSendOtp}
                  disabled={busy === 'send' || resendIn > 0}
                >
                  {busy === 'send'
                    ? 'Sending…'
                    : resendIn > 0
                      ? `Resend OTP in ${resendIn}s`
                      : isOtpSent
                        ? 'Resend OTP'
                        : 'Send OTP'}
                </button>
              </>
            )}

            {isOtpVerified && <div className="otp-success">✅ Mobile number verified</div>}

            <div className="form-field">
              <label className="field-label">State <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">📍</span>
                <select
                  className={inputClass('state', 'field-select')}
                  value={values.state}
                  onChange={(e) => setField('state', e.target.value)}
                  onBlur={() => touch('state')}
                >
                  <option value="">Select your state</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <span className="dropdown-arrow">▼</span>
              </div>
              {renderError('state')}
            </div>

            <div className="form-field">
              <label className="field-label">District <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">🏘️</span>
                <input
                  type="text"
                  className={inputClass('district')}
                  placeholder="e.g. Nashik"
                  value={values.district}
                  onChange={(e) => setField('district', e.target.value)}
                  onBlur={() => touch('district')}
                />
              </div>
              {renderError('district')}
            </div>

            <div className="form-field">
              <label className="field-label">Password <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">🔒</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className={inputClass('password')}
                  placeholder="Minimum 6 characters"
                  value={values.password}
                  onChange={(e) => setField('password', e.target.value)}
                  onBlur={() => touch('password')}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="eye-button"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
              {renderError('password')}
            </div>

            <div className="form-field">
              <label className="field-label">Confirm Password <span className="asterisk">*</span></label>
              <div className="input-container">
                <span className="field-icon">🔒</span>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  className={inputClass('confirmPassword')}
                  placeholder="Re-enter password"
                  value={values.confirmPassword}
                  onChange={(e) => setField('confirmPassword', e.target.value)}
                  onBlur={() => touch('confirmPassword')}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="eye-button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  tabIndex={-1}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? '🙈' : '👁️'}
                </button>
              </div>
              {renderError('confirmPassword')}
            </div>

            <div className="terms-wrapper">
              <p className="terms-text">
                By signing up, you agree to use FarmAssist advice as guidance and to verify important
                decisions with your local agriculture officer.
              </p>
            </div>

            <button type="submit" className="submit-button" disabled={!isOtpVerified || busy === 'submit'}>
              {busy === 'submit' ? 'Creating account…' : 'Create Account'}
            </button>

            <div className="bottom-link">
              <p className="link-text">
                Already have an account?{' '}
                <button type="button" className="switch-link" onClick={() => router.push('/login', 'back')}>
                  Login
                </button>
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default SignUp;
