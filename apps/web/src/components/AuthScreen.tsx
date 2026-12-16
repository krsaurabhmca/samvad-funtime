import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  FolderOpen,
  Lock,
  MessageSquare,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import type { User } from '@funtime/shared';
import { apiClient, saveAuthToken } from '../lib/funtime';
import type { ThemeMode } from '../lib/theme';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: (next: ThemeMode) => void;
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthScreen({ theme, onToggleTheme, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await apiClient.login({ identifier: identifier.trim(), password })
          : await apiClient.register({
              display_name: displayName.trim(),
              mobile: mobile.trim(),
              password,
            });
      saveAuthToken(res.token);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#efeae2] dark:bg-[#0b141a] p-4 relative overflow-hidden">
      {/* Top Emerald Accent Band */}
      <div className="absolute inset-x-0 top-0 h-56 bg-gradient-to-br from-[#006d5b] via-[#008069] to-[#00a884] dark:from-[#0f2a24] dark:to-[#1a3a32]" />

      {/* Theme Toggle */}
      <button
        type="button"
        onClick={() => onToggleTheme(theme === 'dark' ? 'light' : 'dark')}
        title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className="absolute top-4 right-4 z-10 p-2.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white transition cursor-pointer"
      >
        {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="relative z-10 w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center text-white">
          <div className="h-14 w-14 rounded-2xl bg-white shadow-lg flex items-center justify-center text-[#008069] mb-3">
            <MessageSquare className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">Funtime</h1>
          <p className="text-xs text-white/85 mt-0.5">
            Fast, secure messaging &amp; document vault
          </p>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl border border-black/5 dark:border-white/10 bg-white dark:bg-[#111b21] p-7 shadow-2xl">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-[#111b21] dark:text-[#e9edef]">
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-0.5">
              {mode === 'login'
                ? 'Sign in with your mobile number, username, or email'
                : 'Quick setup with just your name and mobile number'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#f0f2f5] dark:bg-[#202c33] p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-xs font-bold rounded-xl transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#008069] dark:bg-[#00a884] text-white shadow-sm'
                  : 'text-[#54656f] dark:text-[#aebac1] hover:text-[#111b21] dark:hover:text-white'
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
              className={`py-2 text-xs font-bold rounded-xl transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#008069] dark:bg-[#00a884] text-white shadow-sm'
                  : 'text-[#54656f] dark:text-[#aebac1] hover:text-[#111b21] dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'login' ? (
              <div>
                <label className="block text-xs font-semibold text-[#3b4a54] dark:text-[#d1d7db] mb-1">
                  Mobile Number, Username, or Email
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#008069] dark:text-[#00a884] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="9876543210 or alice"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f0f2f5] dark:bg-[#202c33] pl-10 pr-3.5 py-2.5 text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] focus:border-[#00a884] focus:bg-white dark:focus:bg-[#202c33] focus:outline-none transition"
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#3b4a54] dark:text-[#d1d7db] mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#008069] dark:text-[#00a884] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alice Johnson"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f0f2f5] dark:bg-[#202c33] pl-10 pr-3.5 py-2.5 text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] focus:border-[#00a884] focus:bg-white dark:focus:bg-[#202c33] focus:outline-none transition"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3b4a54] dark:text-[#d1d7db] mb-1">
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#008069] dark:text-[#00a884] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f0f2f5] dark:bg-[#202c33] pl-10 pr-3.5 py-2.5 text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] focus:border-[#00a884] focus:bg-white dark:focus:bg-[#202c33] focus:outline-none transition"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#3b4a54] dark:text-[#d1d7db] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#008069] dark:text-[#00a884] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f0f2f5] dark:bg-[#202c33] pl-10 pr-10 py-2.5 text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] focus:border-[#00a884] focus:bg-white dark:focus:bg-[#202c33] focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  tabIndex={-1}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#667781] hover:text-[#111b21] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#008069] hover:bg-[#017561] dark:bg-[#00a884] dark:hover:bg-[#06cf9c] disabled:opacity-60 py-3 text-sm font-bold text-white flex items-center justify-center gap-2 shadow-md shadow-[#008069]/20 transition cursor-pointer"
            >
              <span>{loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>

        {/* Bottom Trust Pills */}
        <div className="flex items-center justify-center gap-3 flex-wrap text-[11px] font-semibold text-[#54656f] dark:text-[#8696a0]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 dark:bg-[#111b21] shadow-xs">
            <Zap className="w-3.5 h-3.5 text-[#00a884]" /> Real-time
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 dark:bg-[#111b21] shadow-xs">
            <FolderOpen className="w-3.5 h-3.5 text-[#00a884]" /> Docs Vault
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 dark:bg-[#111b21] shadow-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#00a884]" /> Secure
          </span>
        </div>
      </div>
    </div>
  );
}
