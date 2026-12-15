import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Video,
  Phone,
  Search,
  Info,
  Smile,
  Paperclip,
  Mic,
  Send,
  Check,
  CheckCheck,
  Reply,
  Trash2,
  X,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Copy,
  Share2,
  ChevronDown,
  Pencil,
  Forward,
  Star,
  Pin,
  MoreVertical,
  BellOff,
  Bell,
  Ban,
  CheckSquare,
  FileText,
  Download,
  Image as ImageIcon,
  UserMinus,
  LogOut,
  Camera,
  BarChart3,
  MapPin,
  User as UserIcon,
  Music,
  Film,
  ExternalLink,
  Lock,
  Sparkles,
  EyeOff,
} from 'lucide-react';
import type {
  ChatMessage,
  Conversation,
  LocationData,
  PollData,
  ReplyPreview,
  SharedContactData,
  UserProfile,
} from '../types';
import { Avatar } from './Avatar';
import { ScratchCardBubble } from './ScratchCardBubble';
import { compressImageFile, sanitizeMediaUrl } from '../utils/media';
import { retainModalPickerGuard } from '../utils/calculatorVault';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { VoiceNoteRecorder } from './VoiceNoteRecorder';
import { MessageDeleteModal } from './MessageDeleteModal';
import { CameraCaptureModal } from './CameraCaptureModal';
import { PollModal } from './PollModal';
import {
  ContactShareModal,
  LocationShareModal,
  ViewOnceViewerModal,
} from './ShareAttachModals';
import {
  formatCallDuration,
  formatDateDivider,
  formatLastSeen,
  formatMessageTime,
  WELCOME_HERO_IMAGE,
} from '../utils/format';

interface ChatWindowProps {
  currentUser: UserProfile;
  conversation: Conversation | null;
  usersMap: Record<string, UserProfile>;
  contacts: UserProfile[];
  messages: ChatMessage[];
  typingStates: Record<string, 'typing' | 'recording'>;
  onBackMobile: () => void;
  onSendMessage: (payload: {
    kind: 'text' | 'image' | 'video' | 'audio' | 'file' | 'poll' | 'location' | 'contact';
    text?: string;
    mediaUrl?: string;
    fileName?: string;
    fileSize?: number;
    audioDuration?: number;
    viewOnce?: boolean;
    scratch?: boolean;
    whisper?: boolean;
    expiresAt?: number;
    poll?: PollData;
    location?: LocationData;
    contact?: SharedContactData;
    replyTo?: ReplyPreview;
  }) => void;
  onScratchMessage: (messageId: string) => void;
  onEditMessage: (messageId: string, newText: string) => void;
  onTyping: (isTyping: boolean, mode?: 'typing' | 'recording') => void;
  onReactMessage: (messageId: string, emoji: string) => void;
  onDeleteMessages: (messageIds: string[], scope: 'me' | 'everyone') => void;
  onStarMessage: (messageId: string) => void;
  onPinMessage: (messageId: string) => void;
  onMarkViewOnce: (messageId: string) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onOpenDm: (targetUserId: string) => void;
  onOpenForward: (messagesToForward: ChatMessage[]) => void;
  onTogglePinChat: () => void;
  onToggleMuteChat: () => void;
  onClearChat: () => void;
  onDeleteChat: () => void;
  onRequestRemoveContact: (peer: UserProfile) => void;
  onRemoveGroupMember: (memberId: string) => void;
  onToggleBlockPeer: (peerId: string) => void;
  onStartCall: (callType: 'audio' | 'video') => void;
  onRingBell: (targetUserId?: string) => void;
  onOpenSelfCheck: () => void;
  onCopyInviteLink: () => void;
  onOpenSecondTab: () => void;
  onLockVault?: () => void;
  onToast: (msg: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const EMOJI_PALETTE = [
  '😀', '😂', '🥹', '😍', '🤩', '😎', '🥳', '🤔',
  '🙏', '👍', '👎', '👏', '🙌', '🔥', '❤️', '💯',
  '🎉', '✨', '📞', '📹', '🎵', '☕', '🚀', '✅',
];

function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderRichText(content: string) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = content.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/.test(part)) {
      let validHref: string | null = null;
      try {
        const parsed = new URL(part);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          validHref = parsed.href;
        }
      } catch {
        validHref = null;
      }
      if (!validHref) return <span key={idx}>{part}</span>;
      return (
        <a
          key={idx}
          href={validHref}
          target="_blank"
          rel="noopener noreferrer"
          className="underline text-[#027EB5] dark:text-[#53BDEB] hover:opacity-80 break-all"
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function ChatWindow({
  currentUser,
  conversation,
  usersMap,
  contacts,
  messages,
  typingStates,
  onBackMobile,
  onSendMessage,
  onEditMessage,
  onTyping,
  onReactMessage,
  onDeleteMessages,
  onStarMessage,
  onPinMessage,
  onMarkViewOnce,
  onVotePoll,
  onOpenDm,
  onOpenForward,
  onTogglePinChat,
  onToggleMuteChat,
  onClearChat,
  onDeleteChat,
  onRequestRemoveContact,
  onRemoveGroupMember,
  onToggleBlockPeer,
  onStartCall,
  onRingBell,
  onScratchMessage,
  onOpenSelfCheck,
  onCopyInviteLink,
  onOpenSecondTab,
  onLockVault,
  onToast,
}: ChatWindowProps) {
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<{
    kind: 'image' | 'video';
    mediaUrl: string;
    fileName?: string;
  } | null>(null);

  useEffect(() => {
    if (!showCameraModal) return;
    return retainModalPickerGuard();
  }, [showCameraModal]);
  const [viewOnceMsg, setViewOnceMsg] = useState<ChatMessage | null>(null);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [sendMode, setSendMode] = useState<'normal' | 'scratch' | 'whisper'>('normal');
  const [revealedWhispers, setRevealedWhispers] = useState<Record<string, boolean>>({});
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    setVisibleLimit(60);
  }, [conversation?.id]);

  const hasExpiring = useMemo(
    () => messages.some((m) => Boolean(m.expiresAt)),
    [messages]
  );

  useEffect(() => {
    if (!hasExpiring) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasExpiring]);
  const [replyTo, setReplyTo] = useState<ReplyPreview | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<'overview' | 'media' | 'starred'>('overview');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [menuMsgId, setMenuMsgId] = useState<string | null>(null);
  const [reactMsgId, setReactMsgId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const closeAllMenus = () => {
    setHeaderMenuOpen(false);
    setShowEmoji(false);
    setShowAttachMenu(false);
    setMenuMsgId(null);
    setReactMsgId(null);
  };

  const peerUser = useMemo(() => {
    if (!conversation || conversation.type !== 'dm') return undefined;
    const otherId = conversation.memberIds.find((id) => id !== currentUser.id);
    return otherId ? usersMap[otherId] : undefined;
  }, [conversation, currentUser.id, usersMap]);

  const isPeerBlocked = Boolean(peerUser && currentUser.blockedUserIds?.includes(peerUser.id));
  const isMuted = Boolean(conversation?.mutedBy?.[currentUser.id]);
  const isChatPinned = Boolean(conversation?.pinnedBy?.[currentUser.id]);

  const pinnedMessage = useMemo(() => {
    if (!conversation?.pinnedMessageId) return null;
    return messages.find((m) => m.id === conversation.pinnedMessageId && !m.deleted) || null;
  }, [conversation?.pinnedMessageId, messages]);

  const headerTitle = useMemo(() => {
    if (!conversation) return '';
    if (conversation.type === 'self') return 'Saved Messages (You)';
    if (conversation.type === 'group') return conversation.name || 'Group Chat';
    return peerUser?.name || 'Contact';
  }, [conversation, peerUser]);

  const typingEntries = Object.entries(typingStates);
  const headerSubtitle = useMemo(() => {
    if (!conversation) return '';
    if (typingEntries.length > 0) {
      const [uid, mode] = typingEntries[0];
      const label = mode === 'recording' ? 'recording audio...' : 'typing...';
      if (conversation.type === 'group') {
        return `${usersMap[uid]?.name || 'Someone'} is ${label}`;
      }
      return label;
    }
    if (conversation.type === 'self') return 'Personal notes, voice memos, docs & photos';
    if (conversation.type === 'group') {
      const onlineCount = conversation.memberIds.filter((id) => usersMap[id]?.online).length;
      return `${conversation.memberIds.length} members · ${onlineCount} online`;
    }
    if (!peerUser) return 'offline';
    return peerUser.online ? 'online' : formatLastSeen(peerUser.lastSeen);
  }, [conversation, peerUser, typingEntries, usersMap]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMsg(null);
    setShowEmoji(false);
    setShowAttachMenu(false);
    setSearchOpen(false);
    setSearchQuery('');
    setInfoOpen(false);
    setHeaderMenuOpen(false);
    setIsRecording(false);
    setMenuMsgId(null);
    setReactMsgId(null);
    setSelectMode(false);
    setSelectedIds([]);
    setDeleteTargetIds(null);
  }, [conversation?.id]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation?.id, typingEntries.length]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      const container = messagesContainerRef.current;
      if (!container) return;
      const distFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distFromBottom < 200) {
        requestAnimationFrame(() => {
          listEndRef.current?.scrollIntoView({ behavior: 'auto' });
        });
      }
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onChatBack = (e: Event) => {
      if (lightboxSrc) {
        setLightboxSrc(null);
        e.preventDefault();
        return;
      }
      if (viewOnceMsg) {
        setViewOnceMsg(null);
        e.preventDefault();
        return;
      }
      if (deleteTargetIds) {
        setDeleteTargetIds(null);
        e.preventDefault();
        return;
      }
      if (showCameraModal || previewMedia) {
        setShowCameraModal(false);
        setPreviewMedia(null);
        e.preventDefault();
        return;
      }
      if (showPollModal || showLocationModal || showContactModal) {
        setShowPollModal(false);
        setShowLocationModal(false);
        setShowContactModal(false);
        e.preventDefault();
        return;
      }
      if (infoOpen) {
        setInfoOpen(false);
        e.preventDefault();
        return;
      }
      if (selectMode) {
        setSelectMode(false);
        setSelectedIds([]);
        e.preventDefault();
        return;
      }
      if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery('');
        e.preventDefault();
        return;
      }
      if (showEmoji || showAttachMenu || headerMenuOpen || menuMsgId || reactMsgId) {
        closeAllMenus();
        e.preventDefault();
      }
    };
    window.addEventListener('baatcheet:chat-back', onChatBack);
    return () => window.removeEventListener('baatcheet:chat-back', onChatBack);
  }, [
    lightboxSrc,
    viewOnceMsg,
    deleteTargetIds,
    showCameraModal,
    previewMedia,
    showPollModal,
    showLocationModal,
    showContactModal,
    infoOpen,
    selectMode,
    searchOpen,
    showEmoji,
    showAttachMenu,
    headerMenuOpen,
    menuMsgId,
    reactMsgId,
  ]);

  const filteredMessages = useMemo(() => {
    const active = messages.filter((m) => !m.expiresAt || m.expiresAt > nowTick);
    if (!searchQuery.trim()) return active;
    const q = searchQuery.trim().toLowerCase();
    return active.filter(
      (m) =>
        (m.text || '').toLowerCase().includes(q) ||
        (m.fileName || '').toLowerCase().includes(q) ||
        (m.senderName || '').toLowerCase().includes(q) ||
        (m.poll?.question || '').toLowerCase().includes(q) ||
        (m.location?.label || '').toLowerCase().includes(q) ||
        (m.location?.address || '').toLowerCase().includes(q) ||
        (m.contact?.name || '').toLowerCase().includes(q)
    );
  }, [messages, searchQuery, nowTick]);

  const mediaMessages = useMemo(
    () =>
      messages.filter(
        (m) =>
          !m.deleted &&
          !m.viewOnce &&
          (m.kind === 'image' || m.kind === 'video' || m.kind === 'file' || m.kind === 'audio')
      ),
    [messages]
  );

  const starredMessages = useMemo(
    () => messages.filter((m) => !m.deleted && (m.starredBy || []).includes(currentUser.id)),
    [messages, currentUser.id]
  );

  const handleTextChange = (val: string) => {
    setText(val);
    onTyping(val.trim().length > 0, 'typing');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      onTyping(false, 'typing');
    }, 2000);
  };

  const handleSendText = () => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (editingMsg) {
      if (trimmed !== editingMsg.text) {
        onEditMessage(editingMsg.id, trimmed);
        onToast('Message edited');
      }
      setEditingMsg(null);
      setText('');
      onTyping(false, 'typing');
      if (inputRef.current) inputRef.current.style.height = 'auto';
      return;
    }

    onSendMessage({
      kind: 'text',
      text: trimmed,
      scratch: sendMode === 'scratch' ? true : undefined,
      whisper: sendMode === 'whisper' ? true : undefined,
      expiresAt: sendMode === 'whisper' ? Date.now() + 30_000 : undefined,
      replyTo: replyTo || undefined,
    });
    if (sendMode === 'scratch') {
      setSendMode('normal');
    }
    setText('');
    setReplyTo(null);
    setShowEmoji(false);
    onTyping(false, 'typing');
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    } else if (e.key === 'Escape' && editingMsg) {
      setEditingMsg(null);
      setText('');
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    if (isVideo) {
      if (file.size > 680 * 1024) {
        onToast('Video must be under 680KB for live chat.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPreviewMedia({
            kind: 'video',
            mediaUrl: reader.result,
            fileName: file.name,
          });
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      onToast('Please pick a photo under 15MB.');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 1280, 550 * 1024);
      setPreviewMedia({
        kind: 'image',
        mediaUrl: compressed,
        fileName: file.name,
      });
    } catch {
      onToast('Could not process that image.');
    }
  };

  const handleAudioFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file) return;
    if (file.size > 680 * 1024) {
      onToast('Audio file must be under 680KB for live chat.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSendMessage({
          kind: 'audio',
          mediaUrl: reader.result,
          fileName: file.name,
          replyTo: replyTo || undefined,
        });
        setReplyTo(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDocumentPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file) return;
    if (file.size > 680 * 1024) {
      onToast('File must be under 680KB for live chat.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSendMessage({
          kind: 'file',
          mediaUrl: reader.result,
          fileName: file.name,
          fileSize: file.size,
          replyTo: replyTo || undefined,
        });
        setReplyTo(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const scrollToMessage = (id: string) => {
    const focusEl = () => {
      const el = document.getElementById(`msg-${id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(id);
        window.setTimeout(() => {
          setHighlightedMsgId((cur) => (cur === id ? null : cur));
        }, 1600);
        return true;
      }
      return false;
    };
    if (!focusEl()) {
      setVisibleLimit(Math.max(visibleLimit, filteredMessages.length + 10));
      window.setTimeout(focusEl, 80);
    }
  };

  const toggleSelectMessage = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const canDeleteSelectedForEveryone = useMemo(() => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return false;
    return deleteTargetIds.every((id) => {
      const m = messages.find((x) => x.id === id);
      return m && m.senderId === currentUser.id && !m.deleted;
    });
  }, [deleteTargetIds, messages, currentUser.id]);

  if (!conversation) {
    return (
      <div className="flex-1 h-full bg-[#F0F2F5] dark:bg-[#222E35] flex flex-col items-center justify-center p-8 text-center select-none border-l border-black/5 dark:border-white/5">
        <div className="max-w-md space-y-6">
          <div className="w-72 mx-auto rounded-2xl overflow-hidden shadow-md border border-black/5 dark:border-white/10">
            <img
              src={WELCOME_HERO_IMAGE}
              alt="BaatCheet messaging and video calls"
              referrerPolicy="no-referrer"
              className="w-full h-48 object-cover"
            />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold text-[#111B21] dark:text-[#E9EDEF] tracking-tight">
              BaatCheet Web & Calling
            </h2>
            <p className="text-sm text-[#667781] dark:text-[#8696A0] leading-relaxed">
              Send messages, voice notes, photos, and documents, edit or delete messages anytime, post 24h statuses, and start HD audio or video calls.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onCopyInviteLink}
              className="px-4 py-2.5 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-sm font-medium flex items-center gap-2 transition-colors shadow-xs"
            >
              <Share2 className="w-4 h-4" />
              <span>Copy Invite Link</span>
            </button>
            <button
              type="button"
              onClick={onOpenSecondTab}
              className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#2A3942] hover:bg-[#F5F6F6] dark:hover:bg-[#32434D] text-[#111B21] dark:text-[#E9EDEF] text-sm font-medium border border-black/10 dark:border-white/10 transition-colors"
            >
              Open 2nd Tab to Test
            </button>
            <button
              type="button"
              onClick={onOpenSelfCheck}
              className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#2A3942] hover:bg-[#F5F6F6] dark:hover:bg-[#32434D] text-[#111B21] dark:text-[#E9EDEF] text-sm font-medium border border-black/10 dark:border-white/10 transition-colors"
            >
              Test Cam & Mic
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 h-full flex bg-[#EFEAE2] dark:bg-[#0B141A] relative overflow-hidden">
      {(headerMenuOpen || showEmoji || showAttachMenu || menuMsgId) && (
        <div
          onMouseDown={(e) => {
            if (showEmoji || showAttachMenu) e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (showEmoji || showAttachMenu) e.preventDefault();
          }}
          onClick={closeAllMenus}
          className="fixed inset-0 z-20"
        />
      )}
      {/* Main Chat Column */}
      <div className="flex-1 h-full flex flex-col min-w-0">
        {/* Chat Header OR Multi-Select Toolbar */}
        {selectMode ? (
          <header className="min-h-16 safe-pt px-4 bg-[#008069] dark:bg-[#202C33] text-white flex items-center justify-between gap-3 shrink-0 z-20">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectMode(false);
                  setSelectedIds([]);
                }}
                aria-label="Cancel selection"
                className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-base font-semibold font-mono-nums">
                {selectedIds.length} selected
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  const chosen = messages.filter((m) => selectedIds.includes(m.id) && !m.deleted);
                  if (chosen.length > 0) {
                    onOpenForward(chosen);
                    setSelectMode(false);
                    setSelectedIds([]);
                  }
                }}
                aria-label="Forward selected"
                title="Forward"
                className="w-10 h-10 rounded-full hover:bg-white/15 disabled:opacity-40 flex items-center justify-center"
              >
                <Forward className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => setDeleteTargetIds([...selectedIds])}
                aria-label="Delete selected"
                title="Delete"
                className="w-10 h-10 rounded-full hover:bg-white/15 disabled:opacity-40 flex items-center justify-center"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </header>
        ) : (
          <header className={`min-h-16 safe-pt px-2 sm:px-4 bg-[#075E54] dark:bg-[#202C33] text-white border-b border-black/10 dark:border-white/5 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 ${headerMenuOpen ? 'z-30' : 'z-20'} relative shadow-xs`}>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={onBackMobile}
                aria-label="Back to chats"
                className="md:hidden w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center text-white shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setInfoOpen((v) => !v)}
                className="flex items-center gap-2 sm:gap-3 min-w-0 text-left group"
              >
                <Avatar
                  name={headerTitle}
                  avatarUrl={peerUser?.avatarUrl}
                  color={peerUser?.avatarColor}
                  size="sm"
                  online={peerUser?.online}
                  showOnline={conversation.type === 'dm'}
                  isGroup={conversation.type === 'group'}
                  isSelf={conversation.type === 'self'}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <h2 className="text-[14.5px] sm:text-[15px] font-semibold text-white truncate group-hover:underline">
                      {headerTitle}
                    </h2>
                    {isMuted && <BellOff className="w-3.5 h-3.5 text-white/70 shrink-0" />}
                  </div>
                  <p
                    className={`text-[11.5px] sm:text-xs truncate ${
                      typingEntries.length > 0 || (conversation.type === 'dm' && peerUser?.online)
                        ? 'text-[#8DD5C8] font-medium'
                        : 'text-white/75 dark:text-[#8696A0]'
                    }`}
                  >
                    {headerSubtitle}
                  </p>
                </div>
              </button>
            </div>

            <div className="flex items-center gap-0 sm:gap-1 shrink-0">
              {conversation.type !== 'self' && (
                <>
                  <button
                    type="button"
                    onClick={() => onRingBell(peerUser?.id)}
                    aria-label="Ring Bell to bring online"
                    title={peerUser && !peerUser.online ? `Ring ${peerUser.name} to come online` : 'Send Bell alert'}
                    className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors relative ${
                      peerUser && !peerUser.online
                        ? 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30 hover:text-white'
                        : 'hover:bg-white/15 text-white/90 hover:text-white'
                    }`}
                  >
                    <Bell className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                    {peerUser && !peerUser.online && (
                      <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-2 h-2 rounded-full bg-amber-300 animate-ping" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall('video')}
                    aria-label="Start video call"
                    title="Video call"
                    className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white/90 hover:text-white transition-colors"
                  >
                    <Video className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall('audio')}
                    aria-label="Start audio call"
                    title="Voice call"
                    className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white/90 hover:text-white transition-colors"
                  >
                    <Phone className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  setMenuMsgId(null);
                  setSearchOpen((v) => !v);
                  setSearchQuery('');
                }}
                aria-label="Search messages"
                title="Search messages"
                className={`hidden min-[380px]:flex w-8 h-8 sm:w-10 sm:h-10 rounded-full items-center justify-center transition-colors ${
                  searchOpen
                    ? 'bg-white/20 text-white'
                    : 'hover:bg-white/15 text-white/90 hover:text-white'
                }`}
              >
                <Search className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              </button>
              {onLockVault && (
                <button
                  type="button"
                  onClick={onLockVault}
                  aria-label="Lock app"
                  title="Quick Lock"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full hover:bg-white/15 text-white/90 hover:text-white inline-flex items-center justify-center transition-colors"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowEmoji(false);
                  setShowAttachMenu(false);
                  setMenuMsgId(null);
                  setHeaderMenuOpen((v) => !v);
                }}
                aria-label="Chat options"
                title="More options"
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/15 flex items-center justify-center text-white/90 hover:text-white"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
            </div>

            {/* Chat Header Dropdown Menu */}
            {headerMenuOpen && (
              <div
                onClick={() => setHeaderMenuOpen(false)}
                className="absolute right-3 top-14 z-30 w-52 rounded-xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10 py-1.5 text-sm text-[#111B21] dark:text-[#E9EDEF]"
              >
                <button
                  type="button"
                  onClick={() => setInfoOpen(true)}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                >
                  <Info className="w-4 h-4 text-[#667781]" />
                  <span>{conversation.type === 'group' ? 'Group info' : 'Contact info'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen((v) => !v);
                    setSearchQuery('');
                  }}
                  className="min-[380px]:hidden w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                >
                  <Search className="w-4 h-4 text-[#667781]" />
                  <span>{searchOpen ? 'Close search' : 'Search messages'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(true);
                    setSelectedIds([]);
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                >
                  <CheckSquare className="w-4 h-4 text-[#667781]" />
                  <span>Select messages</span>
                </button>
                <button
                  type="button"
                  onClick={onTogglePinChat}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                >
                  <Pin className="w-4 h-4 text-[#667781]" />
                  <span>{isChatPinned ? 'Unpin chat' : 'Pin chat'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleMuteChat}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                >
                  {isMuted ? <Bell className="w-4 h-4 text-[#667781]" /> : <BellOff className="w-4 h-4 text-[#667781]" />}
                  <span>{isMuted ? 'Unmute notifications' : 'Mute notifications'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClearChat}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                >
                  <Trash2 className="w-4 h-4 text-[#667781]" />
                  <span>Clear chat</span>
                </button>
                {conversation.type !== 'self' && (
                  <button
                    type="button"
                    onClick={onDeleteChat}
                    className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-left"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete chat</span>
                  </button>
                )}
                {peerUser && (
                  <>
                    <button
                      type="button"
                      onClick={() => onRequestRemoveContact(peerUser)}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-left"
                    >
                      <UserMinus className="w-4 h-4" />
                      <span>Remove contact</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleBlockPeer(peerUser.id)}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-left"
                    >
                      <Ban className="w-4 h-4" />
                      <span>{isPeerBlocked ? 'Unblock contact' : 'Block contact'}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </header>
        )}

        {/* Pinned Message Banner */}
        {pinnedMessage && (
          <div className="px-4 py-2 bg-white/95 dark:bg-[#182229] border-b border-black/5 dark:border-white/5 flex items-center justify-between gap-3 z-10">
            <button
              type="button"
              onClick={() => scrollToMessage(pinnedMessage.id)}
              className="flex items-center gap-2.5 min-w-0 text-left flex-1"
            >
              <Pin className="w-4 h-4 text-[#00A884] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#00A884]">Pinned message</p>
                <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate">
                  {pinnedMessage.kind === 'image'
                    ? 'Photo'
                    : pinnedMessage.kind === 'audio'
                    ? 'Voice message'
                    : pinnedMessage.kind === 'file'
                    ? pinnedMessage.fileName || 'Document'
                    : pinnedMessage.text}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onPinMessage(pinnedMessage.id)}
              aria-label="Unpin message"
              className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#667781]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Optional In-Chat Search Strip */}
        {searchOpen && (
          <div className="px-4 py-2 bg-white dark:bg-[#111B21] border-b border-black/5 dark:border-white/5 flex items-center gap-2">
            <Search className="w-4 h-4 text-[#667781] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages or files in this chat..."
              autoFocus
              className="flex-1 bg-transparent text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] focus:outline-none"
            />
            {searchQuery && (
              <span className="text-xs text-[#667781] font-mono-nums">
                {filteredMessages.length} found
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              aria-label="Close search"
              className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#667781]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Messages Timeline */}
        <div
          ref={messagesContainerRef}
          className="flex-1 overflow-y-auto overscroll-contain wa-chat-wallpaper px-2.5 sm:px-6 lg:px-12 py-4 space-y-1.5"
          onClick={() => {
            if (showEmoji) setShowEmoji(false);
            if (showAttachMenu) setShowAttachMenu(false);
            if (headerMenuOpen) setHeaderMenuOpen(false);
            if (menuMsgId) setMenuMsgId(null);
            if (reactMsgId) setReactMsgId(null);
          }}
        >
          {conversation.type !== 'self' && (
            <div className="flex justify-center mb-3">
              <div className="max-w-md px-3.5 py-2 rounded-xl bg-white/85 dark:bg-[#182229]/90 text-[11px] text-[#54656F] dark:text-[#8696A0] text-center shadow-2xs border border-black/5 dark:border-white/5 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#008069] dark:text-[#25D366] shrink-0" />
                <span>
                  Messages and calls are end-to-end encrypted. No one outside of this chat can read or listen to them.
                </span>
              </div>
            </div>
          )}

          {filteredMessages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center py-12">
              <div className="max-w-xs px-5 py-4 rounded-2xl bg-white/85 dark:bg-[#202C33]/90 backdrop-blur-xs shadow-xs border border-black/5 dark:border-white/5">
                <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] leading-relaxed">
                  {searchQuery
                    ? 'No messages match your search.'
                    : conversation.type === 'self'
                    ? 'Use Saved Messages to jot down notes, voice memos, documents, or photos.'
                    : `Say hello to ${headerTitle}! You can send messages, voice notes, photos, files, or start a voice/video call.`}
                </p>
              </div>
            </div>
          )}

          {filteredMessages.length > visibleLimit && (
            <div className="flex justify-center py-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 60)}
                className="px-3.5 py-1.5 rounded-full bg-white/90 dark:bg-[#202C33] text-xs font-medium text-[#075E54] dark:text-[#25D366] shadow-xs border border-black/5 dark:border-white/10 hover:bg-white transition-transform active:scale-95"
              >
                Load older messages ({filteredMessages.length - visibleLimit} more)
              </button>
            </div>
          )}

          {filteredMessages.slice(-visibleLimit).map((msg, idx, visibleArr) => {
            const prevMsg = idx > 0 ? visibleArr[idx - 1] : null;
            const prevDay = prevMsg ? new Date(prevMsg.createdAt).toDateString() : '';
            const curDay = new Date(msg.createdAt).toDateString();
            const showDateDivider = prevDay !== curDay;

            const isMine = msg.senderId === currentUser.id;
            const isFirstInGroup = !prevMsg || prevMsg.senderId !== msg.senderId || showDateDivider;
            const otherMemberIds = conversation.memberIds.filter((id) => id !== currentUser.id);
            const allRead =
              conversation.type === 'self' ||
              (otherMemberIds.length > 0 && otherMemberIds.every((id) => msg.readBy.includes(id)));
            const anyDelivered =
              conversation.type === 'self' ||
              otherMemberIds.some((id) => msg.deliveredTo.includes(id));
            const isStarred = (msg.starredBy || []).includes(currentUser.id);
            const isSelected = selectedIds.includes(msg.id);

            if (msg.kind === 'call' && msg.callMeta) {
              const { callType, status, durationSec } = msg.callMeta;
              const missed = status === 'missed' || status === 'declined';
              return (
                <div key={msg.id}>
                  {showDateDivider && (
                    <div className="flex justify-center my-3">
                      <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] shadow-xs">
                        {formatDateDivider(msg.createdAt)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-center my-2">
                    <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-white/95 dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-xs border border-black/5 dark:border-white/5 text-xs">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center ${
                          missed
                            ? 'bg-red-500/15 text-red-500'
                            : 'bg-[#00A884]/15 text-[#00A884]'
                        }`}
                      >
                        {missed ? (
                          <PhoneMissed className="w-4 h-4" />
                        ) : isMine ? (
                          <PhoneOutgoing className="w-4 h-4" />
                        ) : (
                          <PhoneIncoming className="w-4 h-4" />
                        )}
                      </span>
                      <div>
                        <p className="font-medium">
                          {status === 'completed'
                            ? `${callType === 'video' ? 'Video' : 'Voice'} call`
                            : status === 'declined'
                            ? `${callType === 'video' ? 'Video' : 'Voice'} call declined`
                            : status === 'cancelled'
                            ? `Cancelled ${callType} call`
                            : `Missed ${callType} call`}
                        </p>
                        <p className="text-[11px] text-[#667781] dark:text-[#8696A0] font-mono-nums">
                          {durationSec ? `${formatCallDuration(durationSec)} · ` : ''}
                          {formatMessageTime(msg.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartCall(callType);
                        }}
                        className="ml-2 px-2.5 py-1 rounded-lg bg-[#00A884]/10 hover:bg-[#00A884]/20 text-[#008069] dark:text-[#25D366] font-medium transition-colors"
                      >
                        Call back
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            const reactionEntries = Object.entries(msg.reactions || {}).filter(
              ([, users]) => users.length > 0
            );
            const openMenuUpward = idx >= Math.max(1, visibleArr.length - 3);

            return (
              <div
                key={msg.id}
                id={`msg-${msg.id}`}
                className={menuMsgId === msg.id ? 'relative z-40' : 'relative'}
              >
                {showDateDivider && (
                  <div className="flex justify-center my-3">
                    <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] shadow-xs">
                      {formatDateDivider(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  onClick={() => {
                    if (selectMode) toggleSelectMessage(msg.id);
                  }}
                  onDoubleClick={() => {
                    if (selectMode || msg.deleted || msg.scratch) return;
                    onReactMessage(msg.id, '❤️');
                    setHeartBurstId(msg.id);
                    window.setTimeout(() => {
                      setHeartBurstId((cur) => (cur === msg.id ? null : cur));
                    }, 720);
                  }}
                  onTouchStart={() => {
                    if (selectMode) return;
                    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = window.setTimeout(() => {
                      setHeaderMenuOpen(false);
                      setShowEmoji(false);
                      setShowAttachMenu(false);
                      setMenuMsgId(msg.id);
                    }, 460);
                  }}
                  onTouchMove={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onTouchEnd={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  className={`flex items-center gap-2 ${isMine ? 'justify-end' : 'justify-start'} ${
                    isFirstInGroup ? 'mt-2' : ''
                  } ${selectMode ? 'cursor-pointer py-0.5 px-1 rounded-xl' : ''} ${
                    isSelected ? 'bg-[#00A884]/15' : ''
                  } group relative animate-msg-in`}
                >
                  {heartBurstId === msg.id && (
                    <span className="pointer-events-none absolute left-1/2 top-1/2 z-40 text-2xl animate-heart-burst">
                      ❤️
                    </span>
                  )}
                  {selectMode && (
                    <div
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#00A884] border-[#00A884] text-white'
                          : 'border-[#8696A0]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </div>
                  )}

                  <div
                    className={`relative max-w-[85%] sm:max-w-[70%] md:max-w-[62%] rounded-xl px-3 py-2 shadow-[0_1px_1px_rgba(11,20,26,0.12)] transition-shadow ${
                      highlightedMsgId === msg.id ? 'ring-2 ring-[#00A884] ring-offset-1' : ''
                    } ${
                      isMine
                        ? 'bg-[#E7FFDB] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] rounded-tr-xs shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]'
                        : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-tl-xs shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]'
                    }`}
                  >
                    {/* Always-accessible WhatsApp Dropdown Chevron + Quick React */}
                    {!selectMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHeaderMenuOpen(false);
                          setShowEmoji(false);
                          setShowAttachMenu(false);
                          setReactMsgId(null);
                          setMenuMsgId((prev) => (prev === msg.id ? null : msg.id));
                        }}
                        aria-label="Message options"
                        className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center transition-opacity z-10 ${
                          menuMsgId === msg.id
                            ? 'opacity-100 bg-black/15 dark:bg-white/15'
                            : 'opacity-70 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 bg-black/5 md:bg-transparent hover:bg-black/10 dark:hover:bg-white/10'
                        } text-[#54656F] dark:text-[#AEBAC1]`}
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    )}

                    {/* Forwarded indicator */}
                    {msg.forwarded && !msg.deleted && (
                      <p className="flex items-center gap-1 text-[11px] italic text-[#667781] dark:text-[#8696A0] mb-0.5 pr-6">
                        <Forward className="w-3 h-3" />
                        <span>Forwarded</span>
                      </p>
                    )}

                    {/* Group Sender Name */}
                    {!isMine && conversation.type === 'group' && isFirstInGroup && (
                      <p
                        style={{ color: usersMap[msg.senderId]?.avatarColor || '#00A884' }}
                        className="text-xs font-semibold mb-0.5 pr-6"
                      >
                        {usersMap[msg.senderId]?.name || msg.senderName}
                      </p>
                    )}

                    {/* Reply Quote Block */}
                    {msg.replyTo && !msg.deleted && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          scrollToMessage(msg.replyTo!.id);
                        }}
                        className="w-full text-left mb-1.5 rounded-lg bg-black/5 dark:bg-black/25 p-2 flex items-stretch gap-2 hover:bg-black/10 transition-colors"
                      >
                        <span className="w-[3px] rounded-full bg-[#00A884] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-[#008069] dark:text-[#25D366] truncate">
                            {msg.replyTo.senderId === currentUser.id ? 'You' : msg.replyTo.senderName}
                          </p>
                          <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate">
                            {msg.replyTo.kind === 'image'
                              ? 'Photo'
                              : msg.replyTo.kind === 'audio'
                              ? 'Voice message'
                              : msg.replyTo.kind === 'file'
                              ? msg.replyTo.text || 'Document'
                              : msg.replyTo.text}
                          </p>
                        </div>
                      </button>
                    )}

                    {/* Message Body */}
                    {msg.deleted ? (
                      <p className="text-sm italic text-[#667781] dark:text-[#8696A0] pr-7 flex items-center gap-1.5">
                        <Ban className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        <span>{msg.text}</span>
                      </p>
                    ) : msg.viewOnce && (msg.kind === 'image' || msg.kind === 'video') ? (
                      (() => {
                        const iOpened = (msg.viewedOnceBy || []).includes(currentUser.id);
                        const peerOpened =
                          otherMemberIds.length > 0 &&
                          otherMemberIds.some((id) => (msg.viewedOnceBy || []).includes(id));
                        const isExpiredForMe = isMine
                          ? conversation.type === 'self'
                            ? iOpened || !msg.mediaUrl
                            : peerOpened || !msg.mediaUrl
                          : iOpened || !msg.mediaUrl;
                        const canOpen = !isExpiredForMe && (!isMine || conversation.type === 'self');

                        return (
                          <button
                            type="button"
                            disabled={!canOpen}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (canOpen) setViewOnceMsg(msg);
                            }}
                            className={`flex items-center gap-2.5 pr-7 py-1 text-left ${
                              canOpen ? 'cursor-pointer hover:opacity-85' : 'cursor-default opacity-75'
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-full border-2 border-dashed flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                isExpiredForMe
                                  ? 'border-[#8696A0] text-[#8696A0]'
                                  : 'border-[#00A884] text-[#00A884]'
                              }`}
                            >
                              {isExpiredForMe ? '✓' : '1'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {msg.kind === 'video' ? (
                                <Film className="w-4 h-4 text-[#00A884]" />
                              ) : (
                                <ImageIcon className="w-4 h-4 text-[#00A884]" />
                              )}
                              <span
                                className={`text-sm font-medium ${
                                  isExpiredForMe
                                    ? 'italic text-[#667781] dark:text-[#8696A0]'
                                    : 'text-[#111B21] dark:text-[#E9EDEF]'
                                }`}
                              >
                                {isExpiredForMe
                                  ? 'Opened'
                                  : msg.kind === 'video'
                                  ? 'Video'
                                  : 'Photo'}
                              </span>
                            </div>
                          </button>
                        );
                      })()
                    ) : msg.kind === 'image' && sanitizeMediaUrl(msg.mediaUrl) ? (
                      <div className="space-y-1 pr-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxSrc(sanitizeMediaUrl(msg.mediaUrl)!);
                          }}
                          className="block rounded-lg overflow-hidden max-w-xs sm:max-w-sm"
                        >
                          <img
                            src={sanitizeMediaUrl(msg.mediaUrl)}
                            alt="Shared photo"
                            className="max-h-72 w-auto object-cover rounded-lg"
                          />
                        </button>
                        {msg.text && (
                          <p className="text-[14.5px] leading-snug whitespace-pre-wrap break-words">
                            {renderRichText(msg.text)}
                          </p>
                        )}
                      </div>
                    ) : msg.kind === 'video' && sanitizeMediaUrl(msg.mediaUrl) ? (
                      <div className="space-y-1 pr-2">
                        <video
                          src={sanitizeMediaUrl(msg.mediaUrl)}
                          controls
                          playsInline
                          onClick={(e) => e.stopPropagation()}
                          className="max-h-72 max-w-full rounded-lg bg-black"
                        />
                        {msg.text && (
                          <p className="text-[14.5px] leading-snug whitespace-pre-wrap break-words">
                            {renderRichText(msg.text)}
                          </p>
                        )}
                      </div>
                    ) : msg.kind === 'audio' && sanitizeMediaUrl(msg.mediaUrl) ? (
                      <div className="pr-7">
                        <AudioMessagePlayer
                          src={sanitizeMediaUrl(msg.mediaUrl)!}
                          durationHint={msg.audioDuration}
                          isMine={isMine}
                        />
                      </div>
                    ) : msg.kind === 'poll' && msg.poll ? (
                      <div className="min-w-[230px] sm:min-w-[270px] space-y-2.5 pr-5">
                        <div>
                          <p className="text-[15px] font-semibold leading-snug">
                            {msg.poll.question}
                          </p>
                          <p className="text-[11px] text-[#667781] dark:text-[#8696A0] mt-0.5">
                            {msg.poll.allowMultiple ? 'Select one or more' : 'Select one'}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          {(() => {
                            const totalVotes = msg.poll!.options.reduce(
                              (sum, o) => sum + o.voterIds.length,
                              0
                            );
                            return msg.poll!.options.map((opt) => {
                              const voted = opt.voterIds.includes(currentUser.id);
                              const pct =
                                totalVotes > 0
                                  ? Math.round((opt.voterIds.length / totalVotes) * 100)
                                  : 0;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onVotePoll(msg.id, opt.id);
                                  }}
                                  className="w-full text-left rounded-lg p-2 bg-black/5 dark:bg-black/25 hover:bg-black/10 transition-colors relative overflow-hidden"
                                >
                                  <div
                                    style={{ width: `${pct}%` }}
                                    className="absolute inset-y-0 left-0 bg-[#00A884]/20 transition-all duration-300"
                                  />
                                  <div className="relative flex items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                          voted
                                            ? 'bg-[#00A884] border-[#00A884] text-white'
                                            : 'border-[#8696A0]'
                                        }`}
                                      >
                                        {voted && <Check className="w-2.5 h-2.5" />}
                                      </span>
                                      <span className="font-medium truncate">{opt.text}</span>
                                    </div>
                                    <span className="font-mono-nums text-[11px] text-[#667781] dark:text-[#8696A0] shrink-0">
                                      {opt.voterIds.length}
                                    </span>
                                  </div>
                                </button>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    ) : msg.kind === 'location' && msg.location ? (
                      <div className="min-w-[220px] space-y-2 pr-4">
                        <div className="rounded-lg overflow-hidden bg-emerald-950/20 border border-black/10 dark:border-white/10 p-3 flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0">
                            <MapPin className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold truncate">
                              {msg.location.label || 'Shared Location'}
                            </p>
                            <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                              {msg.location.address}
                            </p>
                          </div>
                        </div>
                        {Number.isFinite(Number(msg.location.lat)) &&
                          Number.isFinite(Number(msg.location.lng)) && (
                            <a
                              href={`https://www.google.com/maps?q=${encodeURIComponent(
                                `${Number(msg.location.lat)},${Number(msg.location.lng)}`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#027EB5] dark:text-[#53BDEB] hover:underline"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open in Maps</span>
                            </a>
                          )}
                      </div>
                    ) : msg.kind === 'contact' && msg.contact ? (
                      <div className="min-w-[220px] space-y-2 pr-4">
                        <div className="flex items-center gap-3 p-2 rounded-lg bg-black/5 dark:bg-black/25">
                          <Avatar
                            name={msg.contact.name}
                            avatarUrl={msg.contact.avatarUrl}
                            color={msg.contact.avatarColor}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold truncate">{msg.contact.name}</p>
                            <p className="text-[11px] text-[#667781] dark:text-[#8696A0] font-mono-nums truncate">
                              {msg.contact.code}
                            </p>
                          </div>
                        </div>
                        {msg.contact.userId && msg.contact.userId !== currentUser.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDm(msg.contact!.userId!);
                            }}
                            className="w-full py-1.5 rounded-lg bg-[#00A884]/15 hover:bg-[#00A884]/25 text-[#008069] dark:text-[#25D366] text-xs font-semibold transition-colors"
                          >
                            Message {msg.contact.name}
                          </button>
                        )}
                      </div>
                    ) : msg.kind === 'file' && sanitizeMediaUrl(msg.mediaUrl, true) ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-lg bg-black/5 dark:bg-black/25 min-w-[210px] pr-4">
                        <div className="w-10 h-10 rounded-lg bg-[#00A884]/15 text-[#008069] dark:text-[#25D366] flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate">
                            {msg.fileName || 'Document'}
                          </p>
                          <p className="text-[11px] text-[#667781] dark:text-[#8696A0] font-mono-nums">
                            {formatBytes(msg.fileSize)}
                          </p>
                        </div>
                        <a
                          href={sanitizeMediaUrl(msg.mediaUrl, true)}
                          download={msg.fileName || 'file'}
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Download file"
                          className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] shrink-0"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    ) : msg.scratch && !msg.deleted ? (
                      <ScratchCardBubble
                        text={msg.text || ''}
                        isMine={isMine}
                        alreadyScratched={Boolean(msg.scratchedBy?.includes(currentUser.id))}
                        onReveal={() => onScratchMessage(msg.id)}
                      />
                    ) : msg.whisper && !msg.deleted ? (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setRevealedWhispers((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }));
                        }}
                        className="cursor-pointer select-none space-y-1 pr-4"
                        title="Tap to reveal / hide whisper"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
                          <span className="flex items-center gap-1">
                            <EyeOff className="w-3 h-3" />
                            <span>Whisper · Silent</span>
                          </span>
                          {msg.expiresAt && (
                            <span className="font-mono-nums px-1.5 py-0.5 rounded-full bg-[#7C3AED]/15">
                              {Math.max(0, Math.ceil((msg.expiresAt - nowTick) / 1000))}s
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[14.5px] leading-snug whitespace-pre-wrap break-words transition-all duration-200 ${
                            revealedWhispers[msg.id] || isMine ? 'blur-0 opacity-100' : 'blur-xs opacity-70'
                          }`}
                        >
                          {renderRichText(msg.text || '')}
                        </p>
                        {!revealedWhispers[msg.id] && !isMine && (
                          <p className="text-[10px] text-[#667781] dark:text-[#8696A0]">
                            Tap to peek whisper
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[14.5px] leading-snug whitespace-pre-wrap break-words pr-6">
                        {renderRichText(msg.text || '')}
                      </p>
                    )}

                    {/* Timestamp, Edited, Starred & Read Ticks */}
                    <div className="flex items-center justify-end gap-1 mt-0.5 select-none">
                      {isStarred && !msg.deleted && (
                        <Star className="w-3 h-3 fill-[#F59E0B] text-[#F59E0B]" />
                      )}
                      {msg.edited && !msg.deleted && (
                        <span className="text-[10px] text-[#667781] dark:text-[#8696A0]">
                          Edited
                        </span>
                      )}
                      <span className="text-[10.5px] text-[#667781] dark:text-[#8696A0] font-mono-nums">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                      {isMine && !msg.deleted && (
                        <span
                          className={
                            allRead
                              ? 'text-[#53BDEB]'
                              : 'text-[#667781] dark:text-[#8696A0]'
                          }
                        >
                          {allRead || anyDelivered ? (
                            <CheckCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </span>
                      )}
                    </div>

                    {/* Reaction Buttons */}
                    {reactionEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 mt-1 -mb-1">
                        {reactionEntries.map(([emoji, users]) => {
                          const iReacted = users.includes(currentUser.id);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onReactMessage(msg.id, emoji);
                              }}
                              className={`px-1.5 py-0.5 rounded-full text-xs flex items-center gap-1 border transition-colors ${
                                iReacted
                                  ? 'bg-[#00A884]/15 border-[#00A884]/40 text-[#111B21] dark:text-white'
                                  : 'bg-white/80 dark:bg-[#111B21]/70 border-black/10 dark:border-white/10'
                              }`}
                            >
                              <span>{emoji}</span>
                              {users.length > 1 && (
                                <span className="text-[10px] font-mono-nums">{users.length}</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Message Context Dropdown Menu */}
                    {menuMsgId === msg.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute ${openMenuUpward ? 'bottom-8' : 'top-8'} ${
                          isMine ? 'right-0' : 'left-0'
                        } z-50 w-52 max-w-[calc(100vw-32px)] max-h-[55vh] overflow-y-auto rounded-xl bg-white dark:bg-[#233138] shadow-2xl border border-black/10 dark:border-white/10 py-1.5 text-xs sm:text-sm text-[#111B21] dark:text-[#E9EDEF]`}
                      >
                        {!msg.deleted && (
                          <>
                            <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-black/5 dark:border-white/5 mb-1">
                              {QUICK_EMOJIS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => {
                                    onReactMessage(msg.id, emoji);
                                    setMenuMsgId(null);
                                  }}
                                  className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-base transition-transform hover:scale-125"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo({
                                  id: msg.id,
                                  senderId: msg.senderId,
                                  senderName: usersMap[msg.senderId]?.name || msg.senderName,
                                  text: msg.fileName || msg.text || '',
                                  kind: msg.kind,
                                });
                                setEditingMsg(null);
                                setMenuMsgId(null);
                                inputRef.current?.focus();
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                            >
                              <Reply className="w-4 h-4 text-[#667781]" />
                              <span>Reply</span>
                            </button>

                            {msg.kind === 'text' && msg.text && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(msg.text || '').catch(() => {});
                                  setMenuMsgId(null);
                                  onToast('Message copied');
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                              >
                                <Copy className="w-4 h-4 text-[#667781]" />
                                <span>Copy</span>
                              </button>
                            )}

                            {isMine && msg.kind === 'text' && !msg.scratch && !msg.whisper && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsg(msg);
                                  setReplyTo(null);
                                  setText(msg.text || '');
                                  setMenuMsgId(null);
                                  inputRef.current?.focus();
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                              >
                                <Pencil className="w-4 h-4 text-[#667781]" />
                                <span>Edit</span>
                              </button>
                            )}

                            {!msg.viewOnce && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuMsgId(null);
                                  onOpenForward([msg]);
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                              >
                                <Forward className="w-4 h-4 text-[#667781]" />
                                <span>Forward</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onStarMessage(msg.id);
                                setMenuMsgId(null);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                            >
                              <Star className={`w-4 h-4 ${isStarred ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#667781]'}`} />
                              <span>{isStarred ? 'Unstar' : 'Star'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onPinMessage(msg.id);
                                setMenuMsgId(null);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                            >
                              <Pin className="w-4 h-4 text-[#667781]" />
                              <span>{conversation.pinnedMessageId === msg.id ? 'Unpin' : 'Pin'}</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setMenuMsgId(null);
                            setSelectMode(true);
                            setSelectedIds([msg.id]);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left"
                        >
                          <CheckSquare className="w-4 h-4 text-[#667781]" />
                          <span>Select</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setMenuMsgId(null);
                            setDeleteTargetIds([msg.id]);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-left"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {typingEntries.length > 0 && (
            <div className="flex justify-start mt-2">
              <div className="bg-white dark:bg-[#202C33] rounded-xl rounded-tl-xs px-4 py-3 shadow-xs flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#8696A0] animate-bounce [animation-delay:-0.3s]" />
                <span className="w-2 h-2 rounded-full bg-[#8696A0] animate-bounce [animation-delay:-0.15s]" />
                <span className="w-2 h-2 rounded-full bg-[#8696A0] animate-bounce" />
              </div>
            </div>
          )}

          <div ref={listEndRef} />
        </div>

        {/* Blocked Contact Banner OR Composer */}
        {isPeerBlocked ? (
          <div className="bg-[#F0F2F5] dark:bg-[#202C33] px-4 py-3 border-t border-black/5 dark:border-white/5 text-center space-y-2">
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              You blocked {peerUser?.name}. Unblock to send messages or call.
            </p>
            <button
              type="button"
              onClick={() => peerUser && onToggleBlockPeer(peerUser.id)}
              className="px-4 py-1.5 rounded-lg bg-[#00A884] text-white text-xs font-semibold hover:bg-[#008f6f]"
            >
              Unblock Contact
            </button>
          </div>
        ) : (
          <footer className={`bg-[#F0F2F5] dark:bg-[#202C33] px-3 sm:px-4 py-2.5 safe-pb border-t border-black/5 dark:border-white/5 shrink-0 relative ${showEmoji || showAttachMenu ? 'z-30' : ''}`}>
            {/* Reply / Edit Banner */}
            {(replyTo || editingMsg) && (
              <div className="mb-2 flex items-center justify-between gap-3 bg-white dark:bg-[#2A3942] rounded-xl px-3 py-2 border border-black/5 dark:border-white/5">
                <div className="flex items-stretch gap-2.5 min-w-0">
                  <span className="w-[3px] rounded-full bg-[#00A884] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#008069] dark:text-[#25D366] truncate">
                      {editingMsg
                        ? 'Editing message'
                        : `Replying to ${replyTo!.senderId === currentUser.id ? 'yourself' : replyTo!.senderName}`}
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                      {editingMsg
                        ? editingMsg.text
                        : replyTo!.kind === 'image'
                        ? 'Photo'
                        : replyTo!.kind === 'audio'
                        ? 'Voice message'
                        : replyTo!.text}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    if (editingMsg) {
                      setEditingMsg(null);
                      setText('');
                    }
                  }}
                  aria-label="Cancel"
                  className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#667781]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Emoji Picker Popover */}
            {showEmoji && (
              <div className="absolute bottom-16 left-3 z-30 w-72 max-w-[calc(100vw-24px)] p-3 rounded-2xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10 grid grid-cols-8 gap-1">
                {EMOJI_PALETTE.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setText((prev) => prev + emoji);
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    className="w-8 h-8 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-lg transition-transform hover:scale-110"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Daily-Use WhatsApp Attachment Grid Popover */}
            {showAttachMenu && (
              <div className="absolute bottom-16 left-3 sm:left-12 z-30 w-72 max-w-[calc(100vw-24px)] rounded-2xl bg-white dark:bg-[#233138] shadow-2xl border border-black/10 dark:border-white/10 p-3.5 grid grid-cols-3 gap-2.5 text-xs text-[#111B21] dark:text-[#E9EDEF]">
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowCameraModal(true);
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center">
                    <Camera className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Camera</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    imageInputRef.current?.click();
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-blue-500/15 text-blue-500 flex items-center justify-center">
                    <ImageIcon className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Gallery</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-violet-500/15 text-violet-500 flex items-center justify-center">
                    <FileText className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Document</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    audioFileInputRef.current?.click();
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-orange-500/15 text-orange-500 flex items-center justify-center">
                    <Music className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Audio</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowPollModal(true);
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center">
                    <BarChart3 className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Poll</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowLocationModal(true);
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-[#00A884]/15 text-[#00A884] flex items-center justify-center">
                    <MapPin className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Location</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowContactModal(true);
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="w-11 h-11 rounded-full bg-cyan-500/15 text-cyan-500 flex items-center justify-center">
                    <UserIcon className="w-5 h-5" />
                  </span>
                  <span className="font-medium">Contact</span>
                </button>
              </div>
            )}

            {isRecording ? (
              <VoiceNoteRecorder
                onCancel={() => {
                  setIsRecording(false);
                  onTyping(false, 'recording');
                }}
                onError={(err) => onToast(err)}
                onSend={(audioDataUrl, durationSec) => {
                  setIsRecording(false);
                  onTyping(false, 'recording');
                  onSendMessage({
                    kind: 'audio',
                    mediaUrl: audioDataUrl,
                    audioDuration: durationSec,
                    replyTo: replyTo || undefined,
                  });
                  setReplyTo(null);
                }}
              />
            ) : (
              <div className="flex items-end gap-1.5 sm:gap-2 w-full min-w-0">
                <div className="flex items-center gap-0.5 shrink-0 pb-0.5">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowEmoji((v) => !v);
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    aria-label="Insert emoji"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors ${
                      showEmoji
                        ? 'text-[#00A884] bg-[#00A884]/10'
                        : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setShowEmoji(false);
                      setShowAttachMenu((v) => !v);
                      inputRef.current?.focus({ preventScroll: true });
                    }}
                    aria-label="Attach media, poll, location or document"
                    title="Attach"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors ${
                      showAttachMenu
                        ? 'text-[#00A884] bg-[#00A884]/10'
                        : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleImagePick}
                    className="hidden"
                  />
                  <input
                    ref={audioFileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleAudioFilePick}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleDocumentPick}
                    className="hidden"
                  />
                </div>

                <div className="flex-1 min-w-0 bg-white dark:bg-[#2A3942] rounded-2xl pl-3 sm:pl-4 pr-1.5 sm:pr-2 py-1.5 border border-black/5 dark:border-white/5 flex flex-col">
                  {sendMode !== 'normal' && !editingMsg && (
                    <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-black/5 dark:border-white/5 text-[11px] font-semibold">
                      <span
                        className={`flex items-center gap-1 truncate ${
                          sendMode === 'scratch'
                            ? 'text-[#008069] dark:text-[#25D366]'
                            : 'text-[#7C3AED] dark:text-[#C4B5FD]'
                        }`}
                      >
                        {sendMode === 'scratch' ? (
                          <>
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Secret Scratch Note</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Whisper (30s silent)</span>
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSendMode('normal');
                          inputRef.current?.focus({ preventScroll: true });
                        }}
                        className="text-[10px] text-[#667781] hover:text-[#111B21] dark:hover:text-white px-1.5 shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
                    <textarea
                      ref={inputRef}
                      rows={1}
                      value={text}
                      onChange={(e) => {
                        handleTextChange(e.target.value);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                      }}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        editingMsg
                          ? 'Edit your message...'
                          : sendMode === 'scratch'
                          ? 'Secret Scratch Note...'
                          : sendMode === 'whisper'
                          ? 'Whisper silently...'
                          : 'Type a message'
                      }
                      className="flex-1 min-w-0 w-full resize-none bg-transparent text-[15px] text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none max-h-[120px] leading-5 py-1"
                    />
                    {!editingMsg && (
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSendMode((m) => (m === 'scratch' ? 'normal' : 'scratch'));
                            inputRef.current?.focus({ preventScroll: true });
                          }}
                          aria-label="Secret Scratch Note"
                          title="Send Secret Scratch Note"
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            sendMode === 'scratch'
                              ? 'bg-[#00A884]/20 text-[#008069] dark:text-[#25D366]'
                              : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1]'
                          }`}
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSendMode((m) => (m === 'whisper' ? 'normal' : 'whisper'));
                            inputRef.current?.focus({ preventScroll: true });
                          }}
                          aria-label="Whisper Mode"
                          title="Whisper Mode (Silent + 30s auto-vanish)"
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            sendMode === 'whisper'
                              ? 'bg-[#7C3AED]/20 text-[#7C3AED] dark:text-[#C4B5FD]'
                              : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1]'
                          }`}
                        >
                          <EyeOff className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setShowAttachMenu(false);
                            setShowEmoji(false);
                            setShowCameraModal(true);
                          }}
                          aria-label="Instant camera photo or video"
                          title="Instant Camera (Photo / Video / View Once)"
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1] hover:text-[#00A884] flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Camera className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 pb-0.5">
                  {text.trim().length > 0 ? (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={handleSendText}
                      aria-label={editingMsg ? 'Save edit' : 'Send message'}
                      className="w-11 h-11 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center transition-transform active:scale-95 shadow-xs"
                    >
                      {editingMsg ? <Check className="w-5 h-5" /> : <Send className="w-5 h-5 ml-0.5" />}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsRecording(true);
                        onTyping(true, 'recording');
                      }}
                      aria-label="Record voice message"
                      title="Record voice note"
                      className="w-11 h-11 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center transition-transform active:scale-95 shadow-xs"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </footer>
        )}
      </div>

      {/* Contact / Group Info Drawer */}
      {infoOpen && (
        <aside className="absolute inset-0 md:static md:w-80 lg:w-96 h-full bg-white dark:bg-[#111B21] border-l border-black/10 dark:border-white/10 flex flex-col z-40">
          <div className="min-h-16 safe-pt px-4 bg-[#F0F2F5] dark:bg-[#202C33] border-b border-black/5 dark:border-white/5 flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              aria-label="Close info"
              className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1]"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              {conversation.type === 'group' ? 'Group Info' : 'Contact Info'}
            </h3>
          </div>

          <div className="px-4 py-2 border-b border-black/5 dark:border-white/5 flex items-center gap-1 bg-white dark:bg-[#111B21]">
            {(['overview', 'media', 'starred'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setInfoTab(t)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  infoTab === t
                    ? 'bg-[#00A884]/15 text-[#008069] dark:text-[#25D366]'
                    : 'text-[#667781] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {infoTab === 'overview' && (
              <>
                <div className="flex flex-col items-center text-center gap-3">
                  <Avatar
                    name={headerTitle}
                    avatarUrl={peerUser?.avatarUrl}
                    color={peerUser?.avatarColor}
                    size="xl"
                    isGroup={conversation.type === 'group'}
                    isSelf={conversation.type === 'self'}
                  />
                  <div>
                    <h4 className="text-xl font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                      {headerTitle}
                    </h4>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0] mt-0.5">
                      {headerSubtitle}
                    </p>
                  </div>

                  {conversation.type !== 'self' && (
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onRingBell(peerUser?.id)}
                        className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Bell className="w-4 h-4" />
                        <span>Ring Bell</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCall('audio')}
                        className="px-4 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#00A884]/15 text-[#008069] dark:text-[#25D366] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                        <span>Audio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCall('video')}
                        className="px-4 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#00A884]/15 text-[#008069] dark:text-[#25D366] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Video className="w-4 h-4" />
                        <span>Video</span>
                      </button>
                    </div>
                  )}
                </div>

                {peerUser && (
                  <div className="space-y-3 pt-4 border-t border-black/5 dark:border-white/5">
                    <div>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0]">About</p>
                      <p className="text-sm text-[#111B21] dark:text-[#E9EDEF] mt-0.5">
                        {peerUser.about}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#667781] dark:text-[#8696A0]">Username / Mobile ID</p>
                      <p className="text-sm font-mono-nums font-semibold text-[#00A884] mt-0.5">
                        {peerUser.code}
                      </p>
                    </div>
                  </div>
                )}

                {conversation.type === 'group' && (
                  <div className="space-y-4 pt-4 border-t border-black/5 dark:border-white/5">
                    {conversation.groupCode && (
                      <div className="p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] flex items-center justify-between">
                        <div>
                          <p className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                            Group Invite Code
                          </p>
                          <p className="text-sm font-mono-nums font-semibold text-[#00A884]">
                            {conversation.groupCode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(conversation.groupCode!).catch(() => {});
                            onToast(`Copied group code ${conversation.groupCode}`);
                          }}
                          className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#54656F] dark:text-[#AEBAC1]"
                          title="Copy group code"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <div>
                      <p className="text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-2">
                        {conversation.memberIds.length} Participants
                      </p>
                      <div className="space-y-2">
                        {conversation.memberIds.map((mid) => {
                          const member = usersMap[mid];
                          if (!member) return null;
                          const canRemove =
                            mid !== currentUser.id &&
                            (!conversation.adminId || conversation.adminId === currentUser.id);
                          return (
                            <div key={mid} className="flex items-center justify-between gap-2 py-1">
                              <div className="flex items-center gap-3 min-w-0">
                                <Avatar
                                  name={member.name}
                                  avatarUrl={member.avatarUrl}
                                  color={member.avatarColor}
                                  size="sm"
                                  online={member.online}
                                  showOnline
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                                    {mid === currentUser.id ? `${member.name} (You)` : member.name}
                                  </p>
                                  <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate font-mono-nums">
                                    {member.code}
                                  </p>
                                </div>
                              </div>
                              {canRemove && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveGroupMember(mid)}
                                  title={`Remove ${member.name}`}
                                  className="px-2.5 py-1 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 shrink-0"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 pt-4 border-t border-black/5 dark:border-white/5 text-sm">
                  <button
                    type="button"
                    onClick={onClearChat}
                    className="w-full py-2.5 px-3 rounded-xl hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left text-[#54656F] dark:text-[#AEBAC1] flex items-center gap-3"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear chat messages</span>
                  </button>
                  {conversation.type !== 'self' && (
                    <button
                      type="button"
                      onClick={onDeleteChat}
                      className="w-full py-2.5 px-3 rounded-xl hover:bg-red-500/10 text-left text-red-600 dark:text-red-400 flex items-center gap-3"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete chat</span>
                    </button>
                  )}
                  {conversation.type === 'group' && (
                    <button
                      type="button"
                      onClick={() => onRemoveGroupMember(currentUser.id)}
                      className="w-full py-2.5 px-3 rounded-xl hover:bg-red-500/10 text-left text-red-600 dark:text-red-400 flex items-center gap-3"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Leave group</span>
                    </button>
                  )}
                  {peerUser && (
                    <>
                      <button
                        type="button"
                        onClick={() => onRequestRemoveContact(peerUser)}
                        className="w-full py-2.5 px-3 rounded-xl hover:bg-red-500/10 text-left text-red-600 dark:text-red-400 flex items-center gap-3"
                      >
                        <UserMinus className="w-4 h-4" />
                        <span>Remove {peerUser.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleBlockPeer(peerUser.id)}
                        className="w-full py-2.5 px-3 rounded-xl hover:bg-red-500/10 text-left text-red-600 dark:text-red-400 flex items-center gap-3"
                      >
                        <Ban className="w-4 h-4" />
                        <span>{isPeerBlocked ? `Unblock ${peerUser.name}` : `Block ${peerUser.name}`}</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}

            {infoTab === 'media' && (
              <div className="space-y-4">
                {mediaMessages.length === 0 ? (
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] text-center py-8">
                    No photos, videos, voice notes, or documents shared yet.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {mediaMessages
                        .filter((m) => m.kind === 'image' && Boolean(sanitizeMediaUrl(m.mediaUrl)))
                        .map((m) => {
                          const safeUrl = sanitizeMediaUrl(m.mediaUrl)!;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setLightboxSrc(safeUrl)}
                              className="aspect-square rounded-lg overflow-hidden bg-black/10"
                            >
                              <img src={safeUrl} alt="Media" className="w-full h-full object-cover" />
                            </button>
                          );
                        })}
                    </div>
                    <div className="space-y-2">
                      {mediaMessages
                        .filter((m) => m.kind === 'video' && Boolean(sanitizeMediaUrl(m.mediaUrl)))
                        .map((m) => (
                          <div key={m.id} className="rounded-xl overflow-hidden bg-black">
                            <video src={sanitizeMediaUrl(m.mediaUrl)} controls playsInline className="w-full max-h-48" />
                          </div>
                        ))}
                    </div>
                    <div className="space-y-2">
                      {mediaMessages
                        .filter((m) => m.kind === 'audio' && Boolean(sanitizeMediaUrl(m.mediaUrl)))
                        .map((m) => (
                          <div
                            key={m.id}
                            className="p-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33]"
                          >
                            <AudioMessagePlayer
                              src={sanitizeMediaUrl(m.mediaUrl)!}
                              durationHint={m.audioDuration}
                              isMine={m.senderId === currentUser.id}
                            />
                          </div>
                        ))}
                    </div>
                    <div className="space-y-2">
                      {mediaMessages
                        .filter((m) => m.kind === 'file' && Boolean(sanitizeMediaUrl(m.mediaUrl, true)))
                        .map((m) => (
                          <a
                            key={m.id}
                            href={sanitizeMediaUrl(m.mediaUrl, true)}
                            download={m.fileName || 'file'}
                            className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:opacity-90"
                          >
                            <FileText className="w-4 h-4 text-[#00A884] shrink-0" />
                            <span className="text-xs font-medium truncate flex-1">{m.fileName}</span>
                            <Download className="w-4 h-4 text-[#667781] shrink-0" />
                          </a>
                        ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {infoTab === 'starred' && (
              <div className="space-y-2.5">
                {starredMessages.length === 0 ? (
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] text-center py-8">
                    No starred messages in this chat yet.
                  </p>
                ) : (
                  starredMessages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setInfoOpen(false);
                        window.setTimeout(() => scrollToMessage(m.id), 60);
                      }}
                      className="w-full text-left p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-black/5 dark:hover:bg-white/10 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696A0]">
                        <span className="font-semibold text-[#008069] dark:text-[#25D366]">
                          {m.senderId === currentUser.id ? 'You' : usersMap[m.senderId]?.name || m.senderName}
                        </span>
                        <span className="font-mono-nums">{formatMessageTime(m.createdAt)}</span>
                      </div>
                      <p className="text-xs text-[#111B21] dark:text-[#E9EDEF] line-clamp-2">
                        {m.kind === 'image' ? 'Photo' : m.kind === 'audio' ? 'Voice message' : m.fileName || m.text}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Delete Confirmation Modal (Delete for everyone vs Delete for me) */}
      {deleteTargetIds && (
        <MessageDeleteModal
          count={deleteTargetIds.length}
          canDeleteForEveryone={canDeleteSelectedForEveryone}
          onDeleteForMe={() => {
            onDeleteMessages(deleteTargetIds, 'me');
            setDeleteTargetIds(null);
            setSelectMode(false);
            setSelectedIds([]);
          }}
          onDeleteForEveryone={() => {
            onDeleteMessages(deleteTargetIds, 'everyone');
            setDeleteTargetIds(null);
            setSelectMode(false);
            setSelectedIds([]);
          }}
          onCancel={() => setDeleteTargetIds(null)}
        />
      )}

      {/* Image Lightbox */}
      {sanitizeMediaUrl(lightboxSrc) && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            aria-label="Close image"
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={sanitizeMediaUrl(lightboxSrc)}
            alt="Full view"
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
          />
        </div>
      )}

      {/* Instant Camera OR Gallery Photo/Video Preview (supports View Once) */}
      {(showCameraModal || previewMedia) && (
        <CameraCaptureModal
          initialMedia={previewMedia}
          onClose={() => {
            setShowCameraModal(false);
            setPreviewMedia(null);
          }}
          onSend={({ kind, mediaUrl, caption, viewOnce }) => {
            onSendMessage({
              kind,
              mediaUrl,
              text: caption,
              viewOnce,
              replyTo: replyTo || undefined,
            });
            setReplyTo(null);
            if (viewOnce) {
              onToast(`Sent as View Once ${kind === 'video' ? 'video' : 'photo'}`);
            }
          }}
        />
      )}

      {/* View Once Protected Media Viewer */}
      {viewOnceMsg && sanitizeMediaUrl(viewOnceMsg.mediaUrl) && (
        <ViewOnceViewerModal
          senderName={usersMap[viewOnceMsg.senderId]?.name || viewOnceMsg.senderName}
          kind={viewOnceMsg.kind === 'video' ? 'video' : 'image'}
          mediaUrl={sanitizeMediaUrl(viewOnceMsg.mediaUrl)!}
          caption={viewOnceMsg.text}
          onConsumed={() => {
            onMarkViewOnce(viewOnceMsg.id);
            setViewOnceMsg(null);
            onToast('View once media expired');
          }}
        />
      )}

      {/* Create Poll Modal */}
      {showPollModal && (
        <PollModal
          onClose={() => setShowPollModal(false)}
          onCreatePoll={(poll) => {
            onSendMessage({
              kind: 'poll',
              poll,
              text: poll.question,
              replyTo: replyTo || undefined,
            });
            setReplyTo(null);
          }}
        />
      )}

      {/* Share Location Modal */}
      {showLocationModal && (
        <LocationShareModal
          onClose={() => setShowLocationModal(false)}
          onSendLocation={(location) => {
            onSendMessage({
              kind: 'location',
              location,
              text: location.label || location.address,
              replyTo: replyTo || undefined,
            });
            setReplyTo(null);
          }}
        />
      )}

      {/* Share Contact Modal */}
      {showContactModal && (
        <ContactShareModal
          contacts={contacts}
          onClose={() => setShowContactModal(false)}
          onSelectContact={(contact) => {
            onSendMessage({
              kind: 'contact',
              contact,
              text: contact.name,
              replyTo: replyTo || undefined,
            });
            setReplyTo(null);
          }}
        />
      )}
    </div>
  );
}
