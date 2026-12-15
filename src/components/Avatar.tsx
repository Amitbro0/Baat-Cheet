import { useState } from 'react';
import { Users, Bookmark } from 'lucide-react';
import { getInitials } from '../utils/format';
import { sanitizeMediaUrl } from '../utils/media';

interface AvatarProps {
  name: string;
  avatarUrl?: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showOnline?: boolean;
  isGroup?: boolean;
  isSelf?: boolean;
}

const SIZE_MAP = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-12 h-12 text-base',
  lg: 'w-16 h-16 text-xl',
  xl: 'w-24 h-24 text-2xl',
};

const DOT_MAP = {
  xs: 'w-2.5 h-2.5 border',
  sm: 'w-2.5 h-2.5 border-[1.5px]',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

export function Avatar({
  name,
  avatarUrl,
  color = '#00A884',
  size = 'md',
  online = false,
  showOnline = false,
  isGroup = false,
  isSelf = false,
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const safeAvatarUrl = sanitizeMediaUrl(avatarUrl);

  return (
    <div className="relative inline-flex shrink-0 select-none">
      {isSelf ? (
        <div
          className={`${SIZE_MAP[size]} rounded-full bg-[#00A884] text-white flex items-center justify-center shadow-xs`}
        >
          <Bookmark className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
        </div>
      ) : isGroup ? (
        <div
          className={`${SIZE_MAP[size]} rounded-full bg-[#008069] dark:bg-[#005C4B] text-white flex items-center justify-center shadow-xs`}
        >
          <Users className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
        </div>
      ) : safeAvatarUrl && !imgError ? (
        <img
          src={safeAvatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${SIZE_MAP[size]} rounded-full object-cover bg-slate-200 dark:bg-slate-700`}
        />
      ) : (
        <div
          style={{ backgroundColor: color }}
          className={`${SIZE_MAP[size]} rounded-full text-white font-semibold flex items-center justify-center tracking-tight`}
        >
          {getInitials(name)}
        </div>
      )}

      {showOnline && online && !isGroup && !isSelf && (
        <span
          title="Online"
          className={`absolute bottom-0 right-0 ${DOT_MAP[size]} rounded-full bg-[#25D366] border-white dark:border-[#111B21]`}
        />
      )}
    </div>
  );
}
