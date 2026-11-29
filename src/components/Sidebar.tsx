import { useMemo, useState } from 'react';
import {
  MessageSquare,
  Phone,
  Video,
  Users,
  Search,
  Sun,
  Moon,
  Share2,
  UserPlus,
  Check,
  CheckCheck,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  SlidersHorizontal,
  ExternalLink,
  Copy,
  Download,
  Mic,
  Image as ImageIcon,
  FileText,
  Pin,
  BellOff,
  CircleDot,
  Plus,
  Trash2,
  UserMinus,
  BarChart2,
  MapPin,
  ContactRound,
  Eye,
} from 'lucide-react';
import type { CallRecord, ChatMessage, Conversation, StatusPost, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { formatCallDuration, formatLastSeen, formatListTime, formatMessageTime } from '../utils/format';

export type SidebarTab = 'chats' | 'status' | 'calls' | 'contacts';

interface SidebarProps {
  currentUser: UserProfile;
  users: UserProfile[];
  usersMap: Record<string, UserProfile>;
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
  calls: CallRecord[];
  statuses: StatusPost[];
  activeConvId: string | null;
  activeTab: SidebarTab;
  darkMode: boolean;
  typingByConv: Record<string, Record<string, 'typing' | 'recording'>>;
  onSelectTab: (tab: SidebarTab) => void;
  onSelectConv: (convId: string) => void;
  onOpenDm: (targetUserId: string) => void;
  onStartDirectCall: (targetUserId: string, callType: 'audio' | 'video') => void;
  onStartConvCall: (convId: string, callType: 'audio' | 'video') => void;
  onOpenNewGroup: () => void;
  onJoinByCode: (code: string) => void;
  onOpenProfile: () => void;
  onOpenMediaCheck: () => void;
  onToggleDark: () => void;
  onCopyInviteLink: () => void;
  onOpenSecondTab: () => void;
  onOpenCreateStatus: () => void;
  onViewStatuses: (posts: StatusPost[], startIndex: number) => void;
  onRequestRemoveContact: (contact: UserProfile) => void;
  onDeleteChat: (convId: string) => void;
  canInstallApp?: boolean;
  onInstallApp?: () => void;
}

export function Sidebar({
  currentUser,
  users,
  usersMap,
  conversations,
  messagesByConv,
  calls,
  statuses,
  activeConvId,
  activeTab,
  darkMode,
  typingByConv,
  onSelectTab,
  onSelectConv,
  onOpenDm,
  onStartDirectCall,
  onStartConvCall,
  onOpenNewGroup,
  onJoinByCode,
  onOpenProfile,
  onOpenMediaCheck,
  onToggleDark,
  onCopyInviteLink,
  onOpenSecondTab,
  onOpenCreateStatus,
  onViewStatuses,
  onRequestRemoveContact,
  onDeleteChat,
  canInstallApp,
  onInstallApp,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'groups'>('all');
  const [joinCode, setJoinCode] = useState('');

  const getConvTitle = (conv: Conversation): string => {
    if (conv.type === 'self') return 'Saved Messages (You)';
    if (conv.type === 'group') return conv.name || 'Group Chat';
    const otherId = conv.memberIds.find((id) => id !== currentUser.id);
    return (otherId && usersMap[otherId]?.name) || 'Contact';
  };

  const getConvPeer = (conv: Conversation): UserProfile | undefined => {
    if (conv.type !== 'dm') return undefined;
    const otherId = conv.memberIds.find((id) => id !== currentUser.id);
    return otherId ? usersMap[otherId] : undefined;
  };

  const getUnreadCount = (convId: string): number => {
    const msgs = messagesByConv[convId] || [];
    let count = 0;
    for (const m of msgs) {
      if (m.senderId !== currentUser.id && !m.readBy.includes(currentUser.id) && m.kind !== 'call') {
        count++;
      }
    }
    return count;
  };

  const totalUnread = useMemo(() => {
    return conversations.reduce((sum, c) => sum + getUnreadCount(c.id), 0);
  }, [conversations, messagesByConv]);

  const unviewedStatusesCount = useMemo(() => {
    return statuses.filter((s) => s.userId !== currentUser.id && !s.viewedBy.includes(currentUser.id)).length;
  }, [statuses, currentUser.id]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations
      .filter((conv) => {
        if (chatFilter === 'unread' && getUnreadCount(conv.id) === 0) return false;
        if (chatFilter === 'groups' && conv.type !== 'group') return false;
        if (!q) return true;
        const title = getConvTitle(conv).toLowerCase();
        if (title.includes(q)) return true;
        const lastMsg = (messagesByConv[conv.id] || []).slice(-1)[0];
        return Boolean(lastMsg?.text?.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const aPinned = Boolean(a.pinnedBy?.[currentUser.id]);
        const bPinned = Boolean(b.pinnedBy?.[currentUser.id]);
        if (aPinned !== bPinned) return aPinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }, [conversations, chatFilter, search, messagesByConv, usersMap, currentUser.id]);

  const otherContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const hidden = new Set(currentUser.hiddenContactIds || []);
    return users
      .filter((u) => u.id !== currentUser.id && !hidden.has(u.id) && !u.hiddenFromDirectory)
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.code.toLowerCase().includes(q) ||
          u.handle.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return b.lastSeen - a.lastSeen;
      });
  }, [users, currentUser.id, currentUser.hiddenContactIds, search]);

  const myStatuses = useMemo(
    () => statuses.filter((s) => s.userId === currentUser.id),
    [statuses, currentUser.id]
  );

  const otherStatusesByUser = useMemo(() => {
    const map = new Map<string, StatusPost[]>();
    for (const s of statuses) {
      if (s.userId === currentUser.id) continue;
      const list = map.get(s.userId) || [];
      list.push(s);
      map.set(s.userId, list);
    }
    return Array.from(map.entries());
  }, [statuses, currentUser.id]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinByCode(joinCode.trim());
    setJoinCode('');
  };

  return (
    <div className="flex h-full w-full md:w-auto shrink-0 bg-white dark:bg-[#111B21] border-r border-black/10 dark:border-white/10">
      {/* Desktop Left Navigation Rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex flex-col items-center justify-between w-16 py-3 bg-[#F0F2F5] dark:bg-[#202C33] border-r border-black/5 dark:border-white/5 shrink-0"
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('chats')}
            aria-label="Chats"
            title="Chats"
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'chats'
                ? 'bg-[#00A884]/15 text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            {totalUnread > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#25D366] text-[#111B21] text-[10px] font-bold flex items-center justify-center font-mono-nums">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('status')}
            aria-label="Status"
            title="Status"
            className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'status'
                ? 'bg-[#00A884]/15 text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <CircleDot className="w-5 h-5" />
            {unviewedStatusesCount > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#25D366]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('calls')}
            aria-label="Calls"
            title="Calls"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'calls'
                ? 'bg-[#00A884]/15 text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Phone className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('contacts')}
            aria-label="Contacts"
            title="Contacts & Join"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'contacts'
                ? 'bg-[#00A884]/15 text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Users className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          {canInstallApp && onInstallApp && (
            <button
              type="button"
              onClick={onInstallApp}
              aria-label="Install BaatCheet App"
              title="Install BaatCheet App"
              className="w-11 h-11 rounded-xl bg-[#00A884]/15 text-[#008069] dark:text-[#25D366] hover:bg-[#00A884]/25 flex items-center justify-center transition-colors"
            >
              <Download className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMediaCheck}
            aria-label="Test Camera and Microphone"
            title="Test Camera & Mic"
            className="w-11 h-11 rounded-xl text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center transition-colors"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            title={darkMode ? 'Light mode' : 'Dark mode'}
            className="w-11 h-11 rounded-xl text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center transition-colors"
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Edit profile"
            title={`${currentUser.name} (${currentUser.code})`}
            className="mt-1 rounded-full hover:ring-2 hover:ring-[#00A884] transition-all"
          >
            <Avatar
              name={currentUser.name}
              avatarUrl={currentUser.avatarUrl}
              color={currentUser.avatarColor}
              size="sm"
            />
          </button>
        </div>
      </nav>

      {/* Main List Column */}
      <div className="flex-1 md:w-[340px] lg:w-[380px] h-full flex flex-col min-w-0 bg-white dark:bg-[#111B21]">
        {/* Top Bar (Emerald Chat #075E54) */}
        <header className="h-16 px-4 bg-[#075E54] dark:bg-[#202C33] text-white flex items-center justify-between gap-2 shrink-0 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onOpenProfile}
              className="md:hidden shrink-0"
              aria-label="Edit profile"
            >
              <Avatar
                name={currentUser.name}
                avatarUrl={currentUser.avatarUrl}
                color={currentUser.avatarColor}
                size="sm"
              />
            </button>
            <h1 className="text-xl font-bold text-white tracking-tight truncate">
              {activeTab === 'chats'
                ? 'BaatCheet'
                : activeTab === 'status'
                ? 'Updates'
                : activeTab === 'calls'
                ? 'Calls'
                : 'Contacts'}
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenNewGroup}
              aria-label="New group"
              title="New group"
              className="w-10 h-10 rounded-full hover:bg-white/15 text-white/90 hover:text-white flex items-center justify-center transition-colors"
            >
              <UserPlus className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onCopyInviteLink}
              aria-label="Share invite link"
              title="Copy invite link"
              className="w-10 h-10 rounded-full hover:bg-white/15 text-white/90 hover:text-white flex items-center justify-center transition-colors"
            >
              <Share2 className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Toggle theme"
              className="md:hidden w-10 h-10 rounded-full hover:bg-white/15 text-white/90 hover:text-white flex items-center justify-center transition-colors"
            >
              {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Search Input */}
        {activeTab !== 'status' && (
          <div className="px-3 pt-2.5 pb-2.5 shrink-0 bg-white dark:bg-[#111B21]">
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#EAF5FE] dark:bg-[#202C33]">
              <Search className="w-4 h-4 text-[#3F4946] dark:text-[#8696A0] shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === 'contacts'
                    ? 'Search name, @username or mobile...'
                    : 'Search or start a new chat'
                }
                className="flex-1 bg-transparent text-sm text-[#131D23] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none"
              />
            </div>

            {activeTab === 'chats' && (
              <div className="flex items-center gap-1.5 mt-2.5">
                {(['all', 'unread', 'groups'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setChatFilter(f)}
                    className={`px-3.5 py-1 rounded-full text-xs font-medium capitalize transition-colors ${
                      chatFilter === f
                        ? 'bg-[#8CF1E1]/70 text-[#00453D] dark:bg-[#00A884]/25 dark:text-[#25D366] font-semibold'
                        : 'bg-[#E5EFF8] dark:bg-[#202C33] text-[#3F4946] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
          {/* CHATS TAB */}
          {activeTab === 'chats' && (
            <>
              {filteredConversations.map((conv) => {
                const peer = getConvPeer(conv);
                const title = getConvTitle(conv);
                const msgs = messagesByConv[conv.id] || [];
                const lastMsg = msgs[msgs.length - 1];
                const unread = getUnreadCount(conv.id);
                const isSelected = conv.id === activeConvId;
                const convTyping = Object.values(typingByConv[conv.id] || {});
                const isTyping = convTyping.length > 0;
                const isPinned = Boolean(conv.pinnedBy?.[currentUser.id]);
                const isMuted = Boolean(conv.mutedBy?.[currentUser.id]);

                const otherMemberIds = conv.memberIds.filter((id) => id !== currentUser.id);
                const isRead =
                  lastMsg &&
                  lastMsg.senderId === currentUser.id &&
                  (conv.type === 'self' ||
                    (otherMemberIds.length > 0 &&
                      otherMemberIds.every((id) => lastMsg.readBy.includes(id))));
                const isDelivered =
                  lastMsg &&
                  lastMsg.senderId === currentUser.id &&
                  (conv.type === 'self' ||
                    otherMemberIds.some((id) => lastMsg.deliveredTo.includes(id)));

                return (
                  <div
                    key={conv.id}
                    className={`group relative w-full flex items-center transition-colors ${
                      isSelected
                        ? 'bg-[#F0F2F5] dark:bg-[#2A3942]'
                        : 'hover:bg-[#F5F6F6] dark:hover:bg-[#202C33]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectConv(conv.id)}
                      className="flex-1 min-w-0 px-3.5 py-3 flex items-center gap-3 text-left"
                    >
                    <Avatar
                      name={title}
                      avatarUrl={peer?.avatarUrl}
                      color={peer?.avatarColor}
                      size="md"
                      online={peer?.online}
                      showOnline={conv.type === 'dm'}
                      isGroup={conv.type === 'group'}
                      isSelf={conv.type === 'self'}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {title}
                        </span>
                        <span
                          className={`text-[11px] font-mono-nums shrink-0 ${
                            unread > 0
                              ? 'text-[#00A884] font-semibold'
                              : 'text-[#667781] dark:text-[#8696A0]'
                          }`}
                        >
                          {lastMsg ? formatListTime(lastMsg.createdAt) : ''}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <div className="flex items-center gap-1 min-w-0 text-[13px] text-[#667781] dark:text-[#8696A0]">
                          {isTyping ? (
                            <span className="text-[#00A884] font-medium">
                              {convTyping[0] === 'recording' ? 'recording audio...' : 'typing...'}
                            </span>
                          ) : lastMsg ? (
                            <>
                              {lastMsg.senderId === currentUser.id &&
                                lastMsg.kind !== 'call' &&
                                !lastMsg.deleted && (
                                  <span
                                    className={`shrink-0 ${
                                      isRead ? 'text-[#53BDEB]' : 'text-[#8696A0]'
                                    }`}
                                  >
                                    {isRead || isDelivered ? (
                                      <CheckCheck className="w-3.5 h-3.5" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" />
                                    )}
                                  </span>
                                )}
                              {lastMsg.viewOnce && !lastMsg.deleted ? (
                                <Eye className="w-3.5 h-3.5 shrink-0 text-[#00A884]" />
                              ) : (
                                <>
                                  {lastMsg.kind === 'image' && !lastMsg.deleted && (
                                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {lastMsg.kind === 'video' && !lastMsg.deleted && (
                                    <Video className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {lastMsg.kind === 'audio' && !lastMsg.deleted && (
                                    <Mic className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {lastMsg.kind === 'file' && !lastMsg.deleted && (
                                    <FileText className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {lastMsg.kind === 'poll' && !lastMsg.deleted && (
                                    <BarChart2 className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {lastMsg.kind === 'location' && !lastMsg.deleted && (
                                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {lastMsg.kind === 'contact' && !lastMsg.deleted && (
                                    <ContactRound className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                </>
                              )}
                              <span className="truncate">
                                {lastMsg.deleted
                                  ? 'This message was deleted'
                                  : lastMsg.viewOnce
                                  ? lastMsg.kind === 'video'
                                    ? 'View once video'
                                    : 'View once photo'
                                  : lastMsg.kind === 'image'
                                  ? 'Photo'
                                  : lastMsg.kind === 'video'
                                  ? 'Video'
                                  : lastMsg.kind === 'audio'
                                  ? `Voice message (${formatCallDuration(lastMsg.audioDuration || 0)})`
                                  : lastMsg.kind === 'file'
                                  ? lastMsg.fileName || 'Document'
                                  : lastMsg.kind === 'poll'
                                  ? `Poll: ${lastMsg.poll?.question || 'Poll'}`
                                  : lastMsg.kind === 'location'
                                  ? lastMsg.location?.label || 'Location'
                                  : lastMsg.kind === 'contact'
                                  ? `Contact: ${lastMsg.contact?.name || 'Contact'}`
                                  : lastMsg.kind === 'call' && lastMsg.callMeta
                                  ? `${lastMsg.callMeta.callType === 'video' ? 'Video' : 'Voice'} call`
                                  : lastMsg.text}
                              </span>
                            </>
                          ) : (
                            <span className="truncate">
                              {conv.type === 'self'
                                ? 'Save notes, docs, photos & voice memos'
                                : 'Tap to start chatting'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isMuted && <BellOff className="w-3.5 h-3.5 text-[#8696A0]" />}
                          {isPinned && <Pin className="w-3.5 h-3.5 text-[#8696A0]" />}
                          {unread > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25D366] text-[#111B21] text-[11px] font-bold flex items-center justify-center font-mono-nums">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                  {conv.type !== 'self' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(conv.id);
                      }}
                      aria-label="Delete chat"
                      title="Delete chat"
                      className="mr-2 w-8 h-8 rounded-full opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-red-500/10 text-[#8696A0] hover:text-red-500 flex items-center justify-center transition-all shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                );
              })}

              {/* Quick Invite / Connect Card */}
              <div className="p-4 bg-[#F7F8FA] dark:bg-[#182229] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">Your Username / Mobile ID</p>
                    <p className="text-sm font-mono-nums font-bold text-[#00A884]">
                      {currentUser.code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(currentUser.code).catch(() => {});
                      onCopyInviteLink();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#00A884] hover:bg-[#008f6f] text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Invite Link</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenSecondTab}
                    className="flex-1 py-2 px-3 rounded-lg bg-white dark:bg-[#202C33] hover:bg-black/5 dark:hover:bg-[#2A3942] text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] border border-black/5 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#00A884]" />
                    <span>Open 2nd Tab</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTab('contacts')}
                    className="flex-1 py-2 px-3 rounded-lg bg-white dark:bg-[#202C33] hover:bg-black/5 dark:hover:bg-[#2A3942] text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] border border-black/5 dark:border-white/10 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 text-[#00A884]" />
                    <span>Find Contacts</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {/* STATUS TAB */}
          {activeTab === 'status' && (
            <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (myStatuses.length > 0) {
                      onViewStatuses(myStatuses, 0);
                    } else {
                      onOpenCreateStatus();
                    }
                  }}
                  className="flex items-center gap-3 flex-1 text-left"
                >
                  <div
                    className={`relative p-0.5 rounded-full ${
                      myStatuses.length > 0 ? 'ring-2 ring-[#00A884]' : ''
                    }`}
                  >
                    <Avatar
                      name={currentUser.name}
                      avatarUrl={currentUser.avatarUrl}
                      color={currentUser.avatarColor}
                      size="md"
                    />
                    {myStatuses.length === 0 && (
                      <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-[#00A884] text-white flex items-center justify-center border-2 border-white dark:border-[#111B21]">
                        <Plus className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                      My Status
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                      {myStatuses.length > 0
                        ? `${myStatuses.length} update · ${formatMessageTime(myStatuses[myStatuses.length - 1].createdAt)}`
                        : 'Tap to add status update'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onOpenCreateStatus}
                  className="px-3 py-1.5 rounded-lg bg-[#00A884] hover:bg-[#008f6f] text-white text-xs font-semibold"
                >
                  Add
                </button>
              </div>

              {otherStatusesByUser.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No friend updates yet
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Statuses shared by your contacts disappear automatically after 24 hours.
                  </p>
                </div>
              ) : (
                otherStatusesByUser.map(([uid, posts]) => {
                  const author = usersMap[uid];
                  const hasUnviewed = posts.some((p) => !p.viewedBy.includes(currentUser.id));
                  const latest = posts[posts.length - 1];
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => onViewStatuses(posts, 0)}
                      className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] text-left"
                    >
                      <div
                        className={`p-0.5 rounded-full ring-2 ${
                          hasUnviewed ? 'ring-[#25D366]' : 'ring-[#8696A0]/40'
                        }`}
                      >
                        <Avatar
                          name={author?.name || 'Contact'}
                          avatarUrl={author?.avatarUrl}
                          color={author?.avatarColor}
                          size="md"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {author?.name || 'Contact'}
                        </p>
                        <p className="text-xs text-[#667781] dark:text-[#8696A0] font-mono-nums">
                          {formatMessageTime(latest.createdAt)}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* CALLS TAB */}
          {activeTab === 'calls' && (
            <>
              {calls.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-[#00A884]/15 text-[#00A884] flex items-center justify-center mx-auto">
                    <Phone className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No recent calls
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Open any chat or contact to start an HD video or voice call.
                  </p>
                </div>
              ) : (
                calls.map((call) => {
                  const isCaller = call.callerId === currentUser.id;
                  const otherId = isCaller ? call.calleeIds[0] : call.callerId;
                  const otherUser = otherId ? usersMap[otherId] : undefined;
                  const conv = conversations.find((c) => c.id === call.conversationId);
                  const title =
                    conv?.type === 'group'
                      ? conv.name || 'Group Call'
                      : otherUser?.name || 'Contact';
                  const missed = call.status === 'missed' || call.status === 'declined';

                  return (
                    <div
                      key={call.id}
                      className="px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={title}
                          avatarUrl={conv?.type === 'group' ? undefined : otherUser?.avatarUrl}
                          color={otherUser?.avatarColor}
                          size="md"
                          isGroup={conv?.type === 'group'}
                        />
                        <div className="min-w-0">
                          <p
                            className={`text-[15px] font-semibold truncate ${
                              missed
                                ? 'text-red-500'
                                : 'text-[#111B21] dark:text-[#E9EDEF]'
                            }`}
                          >
                            {title}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-[#667781] dark:text-[#8696A0] mt-0.5">
                            {missed ? (
                              <PhoneMissed className="w-3.5 h-3.5 text-red-500 shrink-0" />
                            ) : isCaller ? (
                              <PhoneOutgoing className="w-3.5 h-3.5 text-[#00A884] shrink-0" />
                            ) : (
                              <PhoneIncoming className="w-3.5 h-3.5 text-[#00A884] shrink-0" />
                            )}
                            <span className="font-mono-nums truncate">
                              {formatListTime(call.startedAt)}
                              {call.durationSec ? ` · ${formatCallDuration(call.durationSec)}` : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartConvCall(call.conversationId, 'audio')}
                          aria-label="Audio call"
                          className="w-9 h-9 rounded-full hover:bg-[#00A884]/15 text-[#00A884] flex items-center justify-center transition-colors"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartConvCall(call.conversationId, 'video')}
                          aria-label="Video call"
                          className="w-9 h-9 rounded-full hover:bg-[#00A884]/15 text-[#00A884] flex items-center justify-center transition-colors"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {/* CONTACTS TAB */}
          {activeTab === 'contacts' && (
            <div>
              <form
                onSubmit={handleJoinSubmit}
                className="p-3.5 bg-[#F7F8FA] dark:bg-[#182229] space-y-2"
              >
                <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0]">
                  Connect by Username, Mobile No. or Group Code
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="e.g. @aarav, 9876543210, GRP-9124"
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#2A3942] text-xs font-mono-nums text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] border border-black/5 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-xs font-semibold transition-colors"
                  >
                    Connect
                  </button>
                </div>
              </form>

              {otherContacts.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    No other contacts yet
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] leading-relaxed">
                    Share your invite link or open a 2nd browser tab to chat and video call right away.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenSecondTab}
                    className="px-4 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-xs font-semibold transition-colors"
                  >
                    Open 2nd Tab to Test
                  </button>
                </div>
              ) : (
                otherContacts.map((contact) => (
                  <div
                    key={contact.id}
                    className="px-3.5 py-3 flex items-center justify-between gap-2 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDm(contact.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      <Avatar
                        name={contact.name}
                        avatarUrl={contact.avatarUrl}
                        color={contact.avatarColor}
                        size="md"
                        online={contact.online}
                        showOnline
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                            {contact.name}
                          </span>
                          <span className="text-[10px] font-mono-nums text-[#667781] dark:text-[#8696A0]">
                            {contact.code}
                          </span>
                        </div>
                        <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                          {contact.online ? 'online now' : formatLastSeen(contact.lastSeen)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onStartDirectCall(contact.id, 'audio')}
                        aria-label={`Audio call ${contact.name}`}
                        title="Voice call"
                        className="w-8 h-8 rounded-full hover:bg-[#00A884]/15 text-[#00A884] flex items-center justify-center transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartDirectCall(contact.id, 'video')}
                        aria-label={`Video call ${contact.name}`}
                        title="Video call"
                        className="w-8 h-8 rounded-full hover:bg-[#00A884]/15 text-[#00A884] flex items-center justify-center transition-colors"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestRemoveContact(contact)}
                        aria-label={`Remove ${contact.name}`}
                        title="Remove or delete contact"
                        className="w-8 h-8 rounded-full hover:bg-red-500/10 text-[#8696A0] hover:text-red-500 flex items-center justify-center transition-colors"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden h-14 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-black/5 dark:border-white/5 grid grid-cols-4 shrink-0"
        >
          <button
            type="button"
            onClick={() => onSelectTab('chats')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'chats'
                ? 'text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1]'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span>Chats</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('status')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'status'
                ? 'text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1]'
            }`}
          >
            <CircleDot className="w-5 h-5" />
            <span>Status</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('calls')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'calls'
                ? 'text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1]'
            }`}
          >
            <Phone className="w-5 h-5" />
            <span>Calls</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('contacts')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'contacts'
                ? 'text-[#008069] dark:text-[#25D366]'
                : 'text-[#54656F] dark:text-[#AEBAC1]'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>Contacts</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
