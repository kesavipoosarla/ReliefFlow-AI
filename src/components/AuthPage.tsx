import { ShieldAlert, Lock, Mail, User, ArrowRight } from 'lucide-react';
import React, { useState } from 'react';
import { signInWithEmail, signUpWithEmail } from '../lib/dataService';
import { isSupabaseConfigured } from '../lib/supabase';
import type { Profile, UserRole } from '../types/domain';

interface AuthPageProps {
  onAuthenticated: (profile: Profile) => void;
  connectionError?: string | null;
}

export function AuthPage({ onAuthenticated, connectionError }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('coordinator');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const displayError = error || connectionError;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await signInWithEmail(email, password);
        if (res.error || !res.profile) {
          setError(res.error || 'Authentication failed.');
        } else {
          onAuthenticated(res.profile);
        }
      } else {
        if (!fullName.trim()) {
          setError('Full name is required.');
          setLoading(false);
          return;
        }
        const res = await signUpWithEmail({
          fullName,
          email,
          password,
          role,
        });
        if (res.error || !res.profile) {
          setError(res.error || 'Registration failed.');
        } else {
          onAuthenticated(res.profile);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B1528] flex flex-col lg:flex-row">
      {/* Left Dark Navy Operational Overview */}
      <div className="lg:w-1/2 p-8 lg:p-16 flex flex-col justify-between text-white border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded bg-white text-[#0B1528] flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight">
              ReliefFlow AI
            </span>
          </div>

          <div className="mt-12 max-w-md">
            <h1 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-white leading-tight">
              Disaster Relief Command Platform
            </h1>
            <p className="mt-3 text-slate-300 text-sm">
              Emergencies · Essential Inventory · Fleet Routing · 4-Agent Decision Engine
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            <div className="p-3.5 rounded border border-slate-800 bg-slate-900/60">
              <p className="text-xs font-semibold text-white">
                Human Approval Gate
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Coordinator sign-off required prior to dispatch
              </p>
            </div>
            <div className="p-3.5 rounded border border-slate-800 bg-slate-900/60">
              <p className="text-xs font-semibold text-white">
                Zero External Keys
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Deterministic TypeScript rules &amp; OpenStreetMap
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap items-center gap-3">
          <span>
            {isSupabaseConfigured
              ? 'Supabase Live'
              : 'Preview Mode · Local Store'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Roles: Administrator &amp; Coordinator</span>
        </div>
      </div>

      {/* Right Crisp White Form Surface */}
      <div className="lg:w-1/2 bg-white flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded border border-slate-200 mb-8">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 px-4 text-sm font-medium rounded transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 px-4 text-sm font-medium rounded transition-colors ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
          </div>

          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {mode === 'login'
              ? 'Access ReliefFlow AI command workspace'
              : 'Register as Administrator or Relief Coordinator'}
          </p>

          {displayError && (
            <div
              role="alert"
              className="mt-5 p-3 rounded border border-red-200 bg-red-50 text-sm text-red-800"
            >
              {displayError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Ananya Rao"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="coordinator@reliefflow.org"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-role"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Operational Role
                </label>
                <select
                  id="auth-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
                >
                  <option value="coordinator">Relief Coordinator</option>
                  <option value="administrator">Administrator</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-medium rounded flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Authenticating...'
                  : mode === 'login'
                  ? 'Sign In to Dashboard'
                  : 'Create Account'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
