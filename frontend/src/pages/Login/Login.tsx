import React, { useState } from 'react';
import { useIonRouter } from '@ionic/react';
import './Login.css';
import API, { apiError } from '../../services/api';
import { saveSession, routeForRedirect } from '../../utils/auth';
import { useRedirectIfLoggedIn } from '../../hooks/useRedirectIfLoggedIn';

const Login: React.FC = () => {
  useRedirectIfLoggedIn();
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const sessionExpired = new URLSearchParams(window.location.search).get('expired') === '1';

  const router = useIonRouter();

  interface LoginResponse {
    token: string;
    user: { _id: string; name: string };
    redirect?: string;
    message?: string;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!mobileNumber || !password) {
      setError('Please enter both mobile number and password');
      return;
    }

    if (!/^\d{10}$/.test(mobileNumber)) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }

    try {
      setLoading(true);
      const response = await API.post<LoginResponse>('/auth/login', {
        phone: mobileNumber,
        password,
      });

      saveSession(response.data.token, response.data.user);
      router.push(routeForRedirect(response.data.redirect), 'forward', 'replace');
    } catch (err) {
      setError(apiError(err, 'Login failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpClick = () => {
    router.push('/signup', 'forward');
  };

  const handleForgotPassword = () => {
    router.push('/forgot-password', 'forward');
  };

  return (
        <div className="login-container">
          <div className="login-card">
            <div className="logo-section">
              <div className="logo-circle">
                <span className="logo-icon">🌾</span>
              </div>
              <h1 className="app-title">FarmAssist</h1>
              <p className="app-subtitle">Your Smart Farming Partner</p>
            </div>

            <div className="welcome-section">
              <h2 className="welcome-title">Welcome Back!</h2>
              <p className="welcome-subtitle">Login to manage your farm</p>
            </div>

            <form className="login-form" onSubmit={handleLogin}>
              {sessionExpired && !error && (
                <div className="info-message">Your session expired. Please login again.</div>
              )}
              {error && <div className="error-message">{error}</div>}

              <div className="form-group">
                <label className="form-label">Mobile Number</label>
                <div className="input-wrapper">
                  <span className="input-icon">👤</span>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="Enter your mobile number"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    maxLength={10}
                    inputMode="numeric"
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Password</label>
                <div className="input-wrapper">
                  <span className="input-icon">🔒</span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="form-input"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="toggle-password"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? '👁️' : '👁️‍🗨️'}
                  </button>
                </div>
              </div>

              <div className="forgot-password-section">
                <button
                  type="button"
                  className="forgot-password-btn"
                  onClick={handleForgotPassword}
                >
                  Forgot Password?
                </button>
              </div>

              <button type="submit" className="login-btn" disabled={loading}>
                {loading ? 'Logging in…' : 'Login'}
              </button>

              <div className="divider">
                <span>OR</span>
              </div>

              <div className="signup-section">
                <p className="signup-text">
                  Don't have an account?{' '}
                  <button
                    type="button"
                    className="signup-link"
                    onClick={handleSignUpClick}
                  >
                    Sign Up
                  </button>
                </p>
              </div>
            </form>
          </div>
        </div>
  );
};

export default Login;