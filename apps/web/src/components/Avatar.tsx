import { Users } from 'lucide-react';
import { getInitials } from '@funtime/shared';
import { apiClient } from '../lib/funtime';

interface AvatarProps {
  label: string;
  avatarUrl?: string | null;
  isGroup?: boolean;
  online?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
};

export function Avatar({
  label,
  avatarUrl,
  isGroup = false,
  online = false,
  size = 'md',
}: AvatarProps) {
  const resolved = !isGroup ? apiClient.resolveAssetUrl(avatarUrl) : null;

  return (
    <div
      className={`relative ${SIZE_CLASSES[size]} rounded-full bg-emerald-500/15 dark:bg-slate-800 border border-emerald-500/30 dark:border-slate-700 flex items-center justify-center font-semibold text-emerald-700 dark:text-slate-200 shrink-0 overflow-visible`}
    >
      {resolved ? (
        <img
          src={resolved}
          alt={label}
          className="h-full w-full rounded-full object-cover"
        />
      ) : isGroup ? (
        <Users className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
      ) : (
        getInitials(label)
      )}
      {online && (
        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
      )}
    </div>
  );
}
