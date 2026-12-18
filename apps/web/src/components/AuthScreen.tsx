import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Gamepad2,
  Lock,
  Moon,
  PartyPopper,
  Sparkles,
  Sun,
  Trophy,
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
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.login({ identifier: identifier.trim(), password });
      saveAuthToken(res.token);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#f6f3ff] dark:bg-[#0d0a1a] p-4 relative overflow-hidden">
      {/* Playful Arcade / Game Gradient Banner */}
      <div className="absolute inset-x-0 top-0 h-60 bg-gradient-to-br from-[#4f46e5] via-[#7c3aed] to-[#ec4899] dark:from-[#1e1b4b] dark:via-[#311b6b] dark:to-[#4a1040]" />
      <div className="pointer-events-none absolute -top-12 -left-12 h-52 w-52 rounded-full bg-amber-300/20 blur-2xl" />
      <div className="pointer-events-none absolute top-16 -right-10 h-44 w-44 rounded-full bg-cyan-300/25 blur-2xl" />

      {/* Theme Toggle */}
      <button
        type="button"
        onClick={() => onToggleTheme(theme === 'dark' ? 'light' : 'dark')}
        title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className="absolute top-4 right-4 z-10 p-2.5 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-xs text-white transition cursor-pointer"
      >
        {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="relative z-10 w-full max-w-md space-y-5">
        {/* Game & Fun Brand Header */}
        <div className="flex flex-col items-center text-center text-white">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 shadow-xl shadow-purple-950/30 flex items-center justify-center text-[#1e1b4b] mb-3 rotate-[-4deg] ring-4 ring-white/30">
            <Gamepad2 className="w-8 h-8" />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider mb-1">
            <Sparkles className="w-3 h-3 text-amber-200" />
            <span>Play · Hangout · Chat</span>
          </div>
          <h1 className="text-3xl font-black tracking-tight drop-shadow-xs">Funtime</h1>
          <p className="text-xs text-white/90 mt-0.5">
            Jump into your squad room &amp; start playing!
          </p>
        </div>

        {/* Main Card */}
        <div className="rounded-3xl border-2 border-purple-200/60 dark:border-purple-500/20 bg-white dark:bg-[#151127] p-7 shadow-2xl">
          <div className="mb-5">
            <h2 className="text-lg font-extrabold text-[#111b21] dark:text-[#f5f3ff]">Player Login</h2>
            <p className="text-xs text-[#667781] dark:text-[#a59fc4] mt-0.5">
              Enter the player ID and password issued by your Admin
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#3b4a54] dark:text-[#d8d2f4] mb-1">
                Player ID / Mobile / Username
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#7c3aed] dark:text-[#a78bfa] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="player_id or 9876543210"
                  className="w-full rounded-xl border border-purple-200 dark:border-purple-800/60 bg-[#f8f6ff] dark:bg-[#1e1836] pl-10 pr-3.5 py-2.5 text-sm text-[#111b21] dark:text-[#f5f3ff] placeholder-[#8078a8] focus:border-[#7c3aed] focus:bg-white dark:focus:bg-[#251e42] focus:outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3b4a54] dark:text-[#d8d2f4] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7c3aed] dark:text-[#a78bfa] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-purple-200 dark:border-purple-800/60 bg-[#f8f6ff] dark:bg-[#1e1836] pl-10 pr-10 py-2.5 text-sm text-[#111b21] dark:text-[#f5f3ff] placeholder-[#8078a8] focus:border-[#7c3aed] focus:bg-white dark:focus:bg-[#251e42] focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  tabIndex={-1}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8078a8] hover:text-[#111b21] dark:hover:text-white cursor-pointer"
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
              className="w-full rounded-xl bg-gradient-to-r from-[#6366f1] via-[#7c3aed] to-[#ec4899] hover:brightness-110 disabled:opacity-60 py-3 text-sm font-extrabold text-white flex items-center justify-center gap-2 shadow-lg shadow-purple-600/25 transition cursor-pointer"
            >
              <span>{loading ? 'Loading...' : 'Start Playing'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>

        {/* Fun Feature Pills */}
        <div className="flex items-center justify-center gap-2.5 flex-wrap text-[11px] font-bold text-[#5b5280] dark:text-[#c4b5fd]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 dark:bg-[#1a1530] shadow-xs">
            <Zap className="w-3.5 h-3.5 text-amber-500" /> Instant Chat
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 dark:bg-[#1a1530] shadow-xs">
            <PartyPopper className="w-3.5 h-3.5 text-pink-500" /> Squad Rooms
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 dark:bg-[#1a1530] shadow-xs">
            <Trophy className="w-3.5 h-3.5 text-indigo-500" /> Funtime
          </span>
        </div>
      </div>
    </div>
  );
}
