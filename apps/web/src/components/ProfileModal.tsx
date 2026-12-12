import { useRef, useState, type FormEvent } from 'react';
import { Camera, Moon, Sun, Trash2, X } from 'lucide-react';
import type { User } from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import type { ThemeMode } from '../lib/theme';
import { Avatar } from './Avatar';

interface ProfileModalProps {
  user: User;
  theme: ThemeMode;
  onToggleTheme: (next: ThemeMode) => void;
  onUserUpdated: (user: User) => void;
  onClose: () => void;
}

export function ProfileModal({
  user,
  theme,
  onToggleTheme,
  onUserUpdated,
  onClose,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim() || savingProfile) return;
    setSavingProfile(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.updateProfile({ display_name: displayName.trim() });
      onUserUpdated(updated);
      setNotice('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAvatarUpload(file: File) {
    setUploadingAvatar(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.uploadAvatar(file);
      onUserUpdated(updated);
      setNotice('Profile photo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload avatar');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.updateProfile({ avatar_url: '' });
      onUserUpdated(updated);
      setNotice('Profile photo removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove avatar');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (savingPassword) return;
    setSavingPassword(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password changed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">My Profile</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Avatar & Identity */}
        <div className="flex items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <Avatar label={user.display_name} avatarUrl={user.avatar_url} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {user.display_name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              @{user.username} · {user.email}
            </p>
            <div className="flex items-center gap-2 mt-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleAvatarUpload(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
              </button>
              {user.avatar_url && (
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:text-rose-500 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Appearance */}
        <div className="py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Appearance</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Switch between Light and Dark mode</p>
          </div>
          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onToggleTheme('light')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme('dark')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
                theme === 'dark'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
          </div>
        </div>

        {/* Display Name Form */}
        <form onSubmit={handleSaveProfile} className="py-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
            Display Name
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
            >
              {savingProfile ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>

        {/* Change Password Form */}
        <form onSubmit={handleChangePassword} className="pt-4 space-y-2.5">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Change Password</p>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 chars)"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingPassword}
            className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
          >
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>

        {notice && (
          <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {notice}
          </div>
        )}
        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
