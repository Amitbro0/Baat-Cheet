import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  X,
  AtSign,
  Trash2,
  Lock,
  Eye,
  EyeOff,
  LogOut,
  LogIn,
  UserPlus,
  MessageSquare,
  Sparkles,
  Sun,
  Moon,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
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
  darkMode?: boolean;
  onToggleDark?: () => void;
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
  darkMode = false,
  onToggleDark,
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

  const inputBoxClass =
    'flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F3F6F8] dark:bg-[#19252D] border border-[#D4DDE4] dark:border-white/10 focus-within:bg-white dark:focus-within:bg-[#22313B] focus-within:border-[#00A884] focus-within:ring-2 focus-within:ring-[#00A884]/20 transition-all';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 safe-pt safe-pb overflow-hidden ${
        isEdit
          ? 'bg-black/60 backdrop-blur-sm'
          : 'bg-gradient-to-br from-[#E6F2EE] via-[#F2F6F5] to-[#DCECE8] dark:from-[#081016] dark:via-[#0B141A] dark:to-[#0E1E24]'
      }`}
    >
      {/* Subtle animated ambient backdrop orbs (non-edit standalone login screen) */}
      {!isEdit && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <motion.div
            animate={{ x: [0, 18, 0], y: [0, -14, 0], scale: [1, 1.06, 1] }}
            transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-24 -left-20 w-72 h-72 rounded-full bg-[#00A884]/18 dark:bg-[#00A884]/12 blur-3xl"
          />
          <motion.div
            animate={{ x: [0, -20, 0], y: [0, 16, 0], scale: [1, 1.08, 1] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -bottom-24 -right-20 w-80 h-80 rounded-full bg-[#027EB5]/14 dark:bg-[#027EB5]/12 blur-3xl"
          />
        </div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md rounded-3xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-[0_20px_60px_rgba(11,20,26,0.16)] dark:shadow-[0_24px_70px_rgba(0,0,0,0.65)] border border-[#D7E0E6] dark:border-white/10 overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col"
      >
        {/* Hero Brand Header */}
        <div className="relative bg-gradient-to-br from-[#064E45] via-[#075E54] to-[#009677] dark:from-[#162229] dark:via-[#1B2A32] dark:to-[#1F313B] text-white px-5 sm:px-6 py-5 border-b border-black/10 dark:border-white/10 shrink-0 overflow-hidden">
          <div className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-white/[0.08] blur-xl" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <motion.div
                initial={{ scale: 0.85, rotate: -6 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-lg shrink-0"
              >
                <MessageSquare className="w-5 h-5 text-white" />
              </motion.div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-lg font-bold tracking-tight truncate">
                    {isEdit ? 'Profile & Account' : 'BaatCheet'}
                  </h2>
                  {!isEdit && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold tracking-wide text-emerald-100">
                      <ShieldCheck className="w-3 h-3" />
                      <span>HD</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/85 mt-0.5 truncate">
                  {isEdit
                    ? 'Update profile, PIN, or manage session'
                    : authTab === 'login'
                    ? 'Sign in with your ID & PIN to restore chats'
                    : 'Private chats, HD calls & instant alerts'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isEdit && onToggleDark && (
                <button
                  type="button"
                  onClick={onToggleDark}
                  aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={darkMode ? 'Light mode' : 'Dark mode'}
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/15 flex items-center justify-center transition-colors"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              )}
              {isEdit && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {!isEdit && (
            <div className="px-5 sm:px-6 pt-4">
              <div className="relative grid grid-cols-2 bg-[#ECF1F4] dark:bg-[#141F26] border border-[#D7E0E6] dark:border-white/10 p-1 rounded-2xl">
                {[
                  { id: 'register' as const, label: 'New Account', Icon: UserPlus },
                  { id: 'login' as const, label: 'Login Existing', Icon: LogIn },
                ].map(({ id, label, Icon }) => {
                  const active = authTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setAuthTab(id);
                        setError('');
                      }}
                      className={`relative z-10 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'text-[#075E54] dark:text-[#25D366]'
                          : 'text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="onboarding-auth-tab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-xl bg-white dark:bg-[#26353E] shadow-xs border border-black/[0.06] dark:border-white/10"
                        />
                      )}
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={isEdit ? 'edit' : authTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="space-y-4"
              >
                {(isEdit || authTab === 'register') && (
                  <div className="flex flex-col items-center gap-3">
                    <div className="relative group">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt="Profile preview"
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 rounded-full object-cover ring-4 ring-[#00A884]/25 shadow-md"
                        />
                      ) : (
                        <div
                          style={{ backgroundColor: avatarColor }}
                          className="w-20 h-20 rounded-full text-white text-2xl font-semibold flex items-center justify-center ring-4 ring-[#00A884]/25 shadow-md"
                        >
                          {getInitials(name || 'You')}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        title="Upload photo"
                        aria-label="Upload profile photo"
                        className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-md border-2 border-white dark:border-[#202C33] transition-transform active:scale-95"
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
                          className={`relative w-9 h-9 rounded-full overflow-hidden border transition-transform hover:scale-105 ${
                            avatarUrl === url
                              ? 'border-[#00A884] ring-2 ring-[#00A884] ring-offset-2 dark:ring-offset-[#202C33]'
                              : 'border-black/15 dark:border-white/15 opacity-85 hover:opacity-100'
                          }`}
                          title={`Preset avatar ${idx + 1}`}
                        >
                          <img
                            src={url}
                            alt={`Avatar ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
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
                              : 'opacity-90 hover:opacity-100'
                          }`}
                          title="Use initials"
                        >
                          {!avatarUrl && avatarColor === color && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!isEdit && authTab === 'login' && (
                  <div className="p-3 rounded-2xl bg-[#ECF7F4] dark:bg-[#17282D] border border-[#BFE6DB] dark:border-[#00A884]/25 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#00A884] text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#064E45] dark:text-[#25D366]">
                        Welcome back
                      </p>
                      <p className="text-[11px] text-[#3F5350] dark:text-[#9BB0B9]">
                        Your messages, groups &amp; contacts restore automatically.
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-3.5">
                  {(isEdit || authTab === 'register') && (
                    <div>
                      <label className="block text-xs font-semibold text-[#3B4A54] dark:text-[#AEBAC1] mb-1">
                        Your Name
                      </label>
                      <div className={inputBoxClass}>
                        <UserIcon className="w-4 h-4 text-[#00A884] shrink-0" />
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
                          className="w-full bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#3B4A54] dark:text-[#AEBAC1] mb-1">
                      Username or Mobile Number
                    </label>
                    <div className={inputBoxClass}>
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
                        className="w-full bg-transparent text-sm font-mono-nums text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
                      />
                    </div>
                    <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] mt-1">
                      {authTab === 'login' && !isEdit
                        ? 'Enter the exact username or mobile number of your saved ID.'
                        : 'Friends can search & connect with you using this ID.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#3B4A54] dark:text-[#AEBAC1] mb-1">
                      {isEdit ? 'Change PIN / Password (optional)' : 'PIN / Password (4+ characters)'}
                    </label>
                    <div className={inputBoxClass}>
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
                        className="w-full bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((s) => !s)}
                        className="w-7 h-7 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1] flex items-center justify-center shrink-0"
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {(isEdit || authTab === 'register') && (
                    <div>
                      <label className="block text-xs font-semibold text-[#3B4A54] dark:text-[#AEBAC1] mb-1">
                        About
                      </label>
                      <div className={inputBoxClass}>
                        <input
                          type="text"
                          value={about}
                          onChange={(e) => setAbout(e.target.value)}
                          placeholder="Available for chat & calls"
                          maxLength={120}
                          className="w-full bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>

            {error && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2 font-medium"
              >
                {error}
              </motion.p>
            )}

            {loginConflictMessage && !isEdit && authTab === 'login' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/35 space-y-2.5"
              >
                <p className="text-xs font-medium text-amber-900 dark:text-amber-200 leading-relaxed">
                  ⚠️ {loginConflictMessage}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => onClearConflict?.()}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#2A3942] border border-black/10 dark:border-white/10 text-xs font-medium text-[#3B4A54] dark:text-[#AEBAC1] hover:bg-[#F0F2F5]"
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
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    Continue &amp; Logout Other Device
                  </button>
                </div>
              </motion.div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              {isEdit && (
                <div className="flex items-center gap-1.5">
                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#F3F6F8] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#3B4A54] dark:text-[#E9EDEF] hover:bg-[#E7ECEF] dark:hover:bg-[#32434E] flex items-center gap-1.5 transition-colors"
                      title="Log out (your chats stay saved)"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Logout</span>
                    </button>
                  )}
                  {onDeleteAccount &&
                    (confirmDelete ? (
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
                          className="px-2.5 py-2 rounded-xl bg-[#F3F6F8] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-xs font-medium text-[#54656F] dark:text-[#AEBAC1]"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/20 flex items-center gap-1.5 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete ID</span>
                      </button>
                    ))}
                </div>
              )}

              <div className="flex items-center gap-2.5 ml-auto w-full sm:w-auto justify-end">
                {isEdit && onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#F3F6F8] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#3B4A54] dark:text-[#E9EDEF] hover:bg-[#E7ECEF] dark:hover:bg-[#32434E] transition-colors"
                  >
                    Cancel
                  </button>
                )}
                {!(loginConflictMessage && !isEdit && authTab === 'login') && (
                  <motion.button
                    whileTap={{ scale: 0.985 }}
                    type="submit"
                    className={`${
                      isEdit ? 'px-6' : 'w-full sm:w-auto sm:min-w-[200px] px-6'
                    } py-3 rounded-xl bg-gradient-to-r from-[#00A884] to-[#008F6F] hover:brightness-105 text-white text-sm font-semibold transition-all shadow-[0_6px_18px_rgba(0,168,132,0.28)]`}
                  >
                    {isEdit
                      ? 'Save Profile'
                      : authTab === 'login'
                      ? 'Login & Restore Chats'
                      : 'Create Account'}
                  </motion.button>
                )}
              </div>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
