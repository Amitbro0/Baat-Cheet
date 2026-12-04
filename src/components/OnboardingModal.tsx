import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Camera, Check, X, AtSign, Trash2, Lock, Eye, EyeOff, LogOut, LogIn, UserPlus } from 'lucide-react';
import { PRESET_AVATARS, AVATAR_COLORS, getInitials } from '../utils/format';
import { compressImageFile } from '../utils/media';

export interface OnboardingSubmitData {
  mode: 'register' | 'login' | 'edit';
  name: string;
  handle: string;
  pin?: string;
  about: string;
  avatarUrl?: string;
  avatarColor: string;
  forceLogin?: boolean;
}

interface OnboardingModalProps {
  initialTab?: 'register' | 'login';
  initialName?: string;
  initialHandle?: string;
  initialAbout?: string;
  initialAvatarUrl?: string;
  initialColor?: string;
  isEdit?: boolean;
  serverError?: string | null;
  loginConflictMessage?: string | null;
  onClearConflict?: () => void;
  onClose?: () => void;
  onLogout?: () => void;
  onDeleteAccount?: () => void;
  onSubmit: (data: OnboardingSubmitData) => void;
}

export function OnboardingModal({
  initialTab = 'register',
  initialName = '',
  initialHandle = '',
  initialAbout = 'Hey there! I am using BaatCheet.',
  initialAvatarUrl,
  initialColor = AVATAR_COLORS[0],
  isEdit = false,
  serverError = null,
  loginConflictMessage = null,
  onClearConflict,
  onClose,
  onLogout,
  onDeleteAccount,
  onSubmit,
}: OnboardingModalProps) {
  const [authTab, setAuthTab] = useState<'register' | 'login'>(initialTab);
  const [name, setName] = useState(initialName);
  const [handle, setHandle] = useState(initialHandle);
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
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

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Please select an image under 10MB.');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 512, 260 * 1024);
      setAvatarUrl(compressed);
      setError('');
    } catch {
      setError('Could not process that image. Please try another.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const cleanHandle = handle.trim().replace(/^@+/, '').replace(/\s+/g, '');
    if (cleanHandle.length < 3) {
      setError('Enter a username or mobile number (at least 3 characters).');
      return;
    }
    if (!/^[a-zA-Z0-9._+-]{3,30}$/.test(cleanHandle)) {
      setError('Username / mobile number can only use letters, numbers, ., _, +, -');
      return;
    }

    if (!isEdit && authTab === 'login') {
      if (pin.trim().length < 4) {
        setError('Please enter your PIN / Password (at least 4 characters).');
        return;
      }
      onSubmit({
        mode: 'login',
        name: name.trim(),
        handle: cleanHandle,
        pin: pin.trim(),
        about: about.trim() || 'Hey there! I am using BaatCheet.',
        avatarUrl,
        avatarColor,
        forceLogin: Boolean(loginConflictMessage),
      });
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter your name to continue.');
      return;
    }

    if (!isEdit && pin.trim().length < 4) {
      setError('Please set a PIN / Password (at least 4 characters) to protect your chats.');
      return;
    }
    if (isEdit && pin.trim().length > 0 && pin.trim().length < 4) {
      setError('New PIN / Password must be at least 4 characters.');
      return;
    }

    onSubmit({
      mode: isEdit ? 'edit' : 'register',
      name: trimmedName,
      handle: cleanHandle,
      pin: pin.trim() || undefined,
      about: about.trim() || 'Hey there! I am using BaatCheet.',
      avatarUrl,
      avatarColor,
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-md p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-[#202C33]/95 backdrop-blur-xl text-[#111B21] dark:text-[#E9EDEF] shadow-[0_24px_60px_rgba(0,0,0,0.3)] border border-white/20 dark:border-white/10 overflow-hidden max-h-[92dvh] overflow-y-auto"
      >
        <div className="bg-[#008069] dark:bg-[#202C33] text-white px-6 py-5 flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {isEdit ? 'Profile & Account' : 'Welcome to BaatCheet'}
            </h2>
            <p className="text-xs text-white/80 mt-0.5">
              {isEdit
                ? 'Update your profile, PIN, or log out safely'
                : authTab === 'login'
                ? 'Log in with your username / mobile number & PIN to restore chats'
                : 'Create a protected account to keep your chats safe'}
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

        {!isEdit && (
          <div className="grid grid-cols-2 bg-[#F0F2F5] dark:bg-[#111B21] p-1.5 mx-6 mt-5 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setError('');
              }}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                authTab === 'register'
                  ? 'bg-white dark:bg-[#2A3942] text-[#008069] dark:text-[#25D366] shadow-xs'
                  : 'text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>New Account</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setError('');
              }}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                authTab === 'login'
                  ? 'bg-white dark:bg-[#2A3942] text-[#008069] dark:text-[#25D366] shadow-xs'
                  : 'text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login (Existing ID)</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {(isEdit || authTab === 'register') && (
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
          )}

          <div className="space-y-3.5">
            {(isEdit || authTab === 'register') && (
              <div>
                <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Aarav Sharma"
                  maxLength={40}
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                />
              </div>
            )}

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
                    if (error) setError('');
                  }}
                  placeholder="e.g. aarav_99 or 9876543210"
                  maxLength={30}
                  autoFocus={!isEdit && authTab === 'login'}
                  className="w-full bg-transparent text-sm font-mono-nums text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-[#667781] dark:text-[#8696A0] mt-1">
                {authTab === 'login' && !isEdit
                  ? 'Enter the exact username or mobile number of your saved account.'
                  : 'Friends can search & connect with you using this username or mobile number.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                {isEdit ? 'Change PIN / Password (optional)' : 'PIN / Password (4+ characters)'}
              </label>
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] focus-within:ring-2 focus-within:ring-[#00A884]">
                <Lock className="w-4 h-4 text-[#00A884] shrink-0" />
                <input
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={isEdit ? 'Leave blank to keep current PIN' : 'e.g. 1234 or secret123'}
                  maxLength={32}
                  className="w-full bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="text-[#667781] hover:text-[#111B21] dark:hover:text-[#E9EDEF]"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {(isEdit || authTab === 'register') && (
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
            )}
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>
          )}

          {loginConflictMessage && !isEdit && authTab === 'login' && (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 space-y-2.5">
              <p className="text-xs font-medium text-amber-800 dark:text-amber-300 leading-relaxed">
                ⚠️ {loginConflictMessage}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onClearConflict?.()}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cleanHandle = handle.trim().replace(/^@+/, '').replace(/\s+/g, '');
                    onSubmit({
                      mode: 'login',
                      name: name.trim(),
                      handle: cleanHandle,
                      pin: pin.trim(),
                      about: about.trim() || 'Hey there! I am using BaatCheet.',
                      avatarUrl,
                      avatarColor,
                      forceLogin: true,
                    });
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
                >
                  Continue & Logout Other Device
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
            {isEdit && (
              <div className="flex items-center gap-1.5">
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="px-3 py-2 rounded-xl text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-1.5 transition-colors"
                    title="Log out (your chats stay saved)"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                )}
                {onDeleteAccount && (
                  confirmDelete ? (
                    <div className="flex items-center gap-1.5">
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
                        className="px-2 py-2 rounded-xl text-xs text-[#667781] hover:bg-black/5 dark:hover:bg-white/10"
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
                )}
              </div>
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
              {!(loginConflictMessage && !isEdit && authTab === 'login') && (
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-sm font-semibold transition-colors shadow-xs"
                >
                  {isEdit ? 'Save Profile' : authTab === 'login' ? 'Login & Restore Chats' : 'Create Account'}
                </button>
              )}
            </div>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
