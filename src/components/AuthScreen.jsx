import React, { useState } from 'react';
import { ShieldCheck, Lock, Eye, Clock } from 'lucide-react';
import { api } from '../api.js';
import { BrandLogo, BrandMark } from './BrandLogo.jsx';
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
    <div className="min-h-screen bg-[#012216] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-gradient-to-br from-[#013220] via-[#04442C] to-[#065236] text-white p-8 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/10">
        <div>
          <div className="inline-flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-xs border border-white/10">
            <BrandMark size="sm" variant="light" />
            <span className="text-xs font-semibold tracking-wider uppercase text-emerald-100">
              Enterprise HRMS Portal
            </span>
          </div>

          <h1 className="mt-8 text-3xl lg:text-4xl font-bold tracking-tight">
            {authStatus.companyName || 'VAIKUNTHAN PVT LTD'}
          </h1>
          <p className="mt-3 text-sm lg:text-base text-slate-300 leading-relaxed max-w-md">
            Corporate Attendance Register, Leave Tracking, and Audit Reporting
            Platform built for disciplined small-team operations.
          </p>

          <div className="mt-8 space-y-3.5 max-w-md">
            <div className="flex items-start gap-3 rounded-xl bg-white/5 p-3.5 border border-white/10">
              <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">Single Authorized Admin</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Strict role-based access control. No public registration.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-white/5 p-3.5 border border-white/10">
              <Clock className="h-5 w-5 text-emerald-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">
                  Asia/Kolkata (IST) & Flexible Hours
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Manual IN/OUT tracking, Sunday weekly off, full audit trail.
                </div>
              </div>
            </div>
            {authStatus.hrViewerEnabled && (
              <div className="flex items-start gap-3 rounded-xl bg-white/5 p-3.5 border border-white/10">
                <Eye className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold">
                    HR/Staff View-Only Access Enabled
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    Authorized HR/Staff credentials allow read-only reporting.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 text-xs text-slate-400">
          VAIKUNTHAN PVT LTD • Internal Attendance System • Timezone: Asia/Kolkata
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 bg-[#F3F5F8] flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md enterprise-card p-7 sm:p-8">
          <div className="mb-5 pb-4 border-b border-slate-100 flex items-center justify-between">
            <BrandLogo
              size="sm"
              variant="dark"
              companyName={authStatus.companyName || 'VAIKUNTHAN PVT LTD'}
              subtitle="HRMS Portal"
            />
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[#013220]">
              <Lock className="h-4 w-4" />
            </div>
          </div>

          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isSetup ? 'Initial Admin Provisioning' : 'Sign In to Workspace'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSetup
                ? 'One-time setup for the sole authorized Admin account'
                : 'Sign in with your active Admin or enabled HR/Staff credentials'}
            </p>
          </div>

          {error && (
            <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                className="enterprise-input"
                placeholder={isSetup ? 'e.g. admin' : 'Enter your username'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            {isSetup && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    className="enterprise-input"
                    placeholder="Authorized Administrator Name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                    Corporate Email (Optional)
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
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Password
              </label>
              <PasswordInput
                required
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                placeholder={isSetup ? 'Minimum 8 characters' : 'Enter your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {isSetup && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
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
              className="btn-primary w-full py-2.5 mt-2"
            >
              {submitting
                ? 'Authenticating...'
                : isSetup
                  ? 'Create Sole Admin & Enter Register'
                  : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] text-slate-400">
            Public registration is permanently disabled. Access is controlled by
            the VAIKUNTHAN PVT LTD Administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
