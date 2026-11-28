import { useEffect, useRef, useState } from 'react';
import { Camera, Check, X, AtSign, Trash2 } from 'lucide-react';
import { PRESET_AVATARS, AVATAR_COLORS, getInitials } from '../utils/format';

interface OnboardingModalProps {
  initialName?: string;
  initialHandle?: string;
  initialAbout?: string;
  initialAvatarUrl?: string;
  initialColor?: string;
  isEdit?: boolean;
  serverError?: string | null;
  onClose?: () => void;
  onDeleteAccount?: () => void;
  onSubmit: (data: {
    name: string;
    handle: string;
    about: string;
    avatarUrl?: string;
    avatarColor: string;
  }) => void;
}

function suggestHandleFromName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
}

export function OnboardingModal({
  initialName = '',
  initialHandle = '',
  initialAbout = 'Hey there! I am using BaatCheet.',
  initialAvatarUrl,
  initialColor = AVATAR_COLORS[0],
  isEdit = false,
  serverError = null,
  onClose,
  onDeleteAccount,
  onSubmit,
}: OnboardingModalProps) {
  const [name, setName] = useState(initialName);
  const [handle, setHandle] = useState(initialHandle);
  const [handleEdited, setHandleEdited] = useState(Boolean(initialHandle));
  const [about, setAbout] = useState(initialAbout);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(initialAvatarUrl);
  const [avatarColor, setAvatarColor] = useState(initialColor);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (serverError) {
      setError(serverError);
    }
  }, [serverError]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!handleEdited && !isEdit) {
      setHandle(suggestHandleFromName(val));
    }
    if (error) setError('');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Please select an image under 3MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter your name to continue.');
      return;
    }
    const cleanHandle = handle.trim().replace(/^@+/, '').replace(/\s+/g, '');
    if (cleanHandle.length < 3) {
      setError('Enter a username or mobile number (at least 3 characters).');
      return;
    }
    if (!/^[a-zA-Z0-9._+-]{3,30}$/.test(cleanHandle)) {
      setError('Username / mobile number can only use letters, numbers, ., _, +, -');
      return;
    }

    onSubmit({
      name: trimmedName,
      handle: cleanHandle,
      about: about.trim() || 'Hey there! I am using BaatCheet.',
      avatarUrl,
      avatarColor,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-black/5 dark:border-white/10 overflow-hidden max-h-[95vh] overflow-y-auto">
        <div className="bg-[#008069] dark:bg-[#202C33] text-white px-6 py-5 flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {isEdit ? 'Profile & Account' : 'Welcome to BaatCheet'}
            </h2>
            <p className="text-xs text-white/80 mt-0.5">
              {isEdit
                ? 'Update your name, username / mobile number, or remove account'
                : 'Set your name and a username or mobile number ID'}
            </p>
          </div>
          {isEdit && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Avatar Preview & Picker */}
          <div className="flex flex-col items-center gap-3">
            <div className="relative group">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profile preview"
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-full object-cover ring-4 ring-[#00A884]/20"
                />
              ) : (
                <div
                  style={{ backgroundColor: avatarColor }}
                  className="w-20 h-20 rounded-full text-white text-2xl font-semibold flex items-center justify-center ring-4 ring-[#00A884]/20"
                >
                  {getInitials(name || 'You')}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title="Upload photo"
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-md transition-colors"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-center">
              {PRESET_AVATARS.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setAvatarUrl(url)}
                  className={`relative w-9 h-9 rounded-full overflow-hidden transition-transform hover:scale-105 ${
                    avatarUrl === url ? 'ring-2 ring-[#00A884] ring-offset-2 dark:ring-offset-[#202C33]' : 'opacity-80 hover:opacity-100'
                  }`}
                  title={`Preset avatar ${idx + 1}`}
                >
                  <img src={url} alt={`Avatar ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                </button>
              ))}
              {AVATAR_COLORS.slice(0, 4).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    setAvatarUrl(undefined);
                    setAvatarColor(color);
                  }}
                  style={{ backgroundColor: color }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-semibold transition-transform hover:scale-105 ${
                    !avatarUrl && avatarColor === color
                      ? 'ring-2 ring-[#00A884] ring-offset-2 dark:ring-offset-[#202C33]'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                  title="Use initials"
                >
                  {!avatarUrl && avatarColor === color && <Check className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                Your Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                maxLength={40}
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none focus:ring-2 focus:ring-[#00A884]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                Username or Mobile Number
              </label>
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] focus-within:ring-2 focus-within:ring-[#00A884]">
                <AtSign className="w-4 h-4 text-[#00A884] shrink-0" />
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => {
                    setHandle(e.target.value);
                    setHandleEdited(true);
                    if (error) setError('');
                  }}
                  placeholder="e.g. aarav_99 or 9876543210"
                  maxLength={30}
                  className="w-full bg-transparent text-sm font-mono-nums text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-[#667781] dark:text-[#8696A0] mt-1">
                Friends can search & connect with you using this username or mobile number.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                About
              </label>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                placeholder="Available for chat & calls"
                maxLength={120}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none focus:ring-2 focus:ring-[#00A884]"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            {isEdit && onDeleteAccount ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onDeleteAccount}
                    className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-2 rounded-xl text-xs text-[#667781] hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete ID</span>
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              {isEdit && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] transition-colors"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-sm font-semibold transition-colors shadow-xs"
              >
                {isEdit ? 'Save Profile' : 'Start Chatting'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
