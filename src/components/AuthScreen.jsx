import React, { useState } from 'react';
import { api } from '../api.js';
import { BrandLogo } from './BrandLogo.jsx';
import { PasswordInput } from './PasswordInput.jsx';

export function AuthScreen({ authStatus, onSuccess }) {
  const isSetup = !authStatus.initialized;
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (isSetup) {
      if (password !== confirmPassword) {
        setError('Passwords do not match');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = isSetup
        ? await api.setupAdmin({
            username,
            full_name: fullName,
            email,
            password,
          })
        : await api.login({ username, password });
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md enterprise-card overflow-hidden">
        <div className="bg-[#013220] px-6 py-5 text-white">
          <BrandLogo
            size="md"
            variant="light"
            companyName={authStatus.companyName || 'VAIKUNTHAN PVT LTD'}
            subtitle="Attendance Register • Asia/Kolkata (IST)"
          />
        </div>

        <div className="p-6 sm:p-7">
          <h1 className="text-lg font-semibold text-slate-900">
            {isSetup ? 'Initial Admin Setup' : 'Sign In'}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {isSetup
              ? 'One-time setup for the sole authorized Admin account.'
              : 'Use your active Admin or enabled HR/Staff credentials.'}
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                className="enterprise-input"
                placeholder="Enter username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            {isSetup && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    className="enterprise-input"
                    placeholder="Administrator name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    className="enterprise-input"
                    placeholder="admin@vaikunthan.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <PasswordInput
                required
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                placeholder={isSetup ? 'Minimum 8 characters' : 'Enter password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {isSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm Password
                </label>
                <PasswordInput
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5"
            >
              {submitting
                ? 'Signing in...'
                : isSetup
                  ? 'Create Admin Account'
                  : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
