import { useMemo, useState } from 'react';
import { X, Forward, Check, Search } from 'lucide-react';
import type { Conversation, UserProfile } from '../types';
import { Avatar } from './Avatar';

interface ForwardModalProps {
  currentUser: UserProfile;
  conversations: Conversation[];
  usersMap: Record<string, UserProfile>;
  messageCount: number;
  onForward: (targetConvIds: string[]) => void;
  onClose: () => void;
}

export function ForwardModal({
  currentUser,
  conversations,
  usersMap,
  messageCount,
  onForward,
  onClose,
}: ForwardModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .map((conv) => {
        const otherId = conv.memberIds.find((id) => id !== currentUser.id);
        const peer = otherId ? usersMap[otherId] : undefined;
        const title =
          conv.type === 'self'
            ? 'Saved Messages (You)'
            : conv.type === 'group'
            ? conv.name || 'Group Chat'
            : peer?.name || 'Contact';
        return { conv, peer, title };
      })
      .filter((item) => !q || item.title.toLowerCase().includes(q));
  }, [conversations, currentUser.id, usersMap, query]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col">
        <div className="bg-[#008069] dark:bg-[#202C33] text-white px-5 py-4 flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Forward className="w-5 h-5" />
            <h3 className="text-base font-semibold">
              Forward {messageCount > 1 ? `${messageCount} messages` : 'message'} to...
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10">
            <Search className="w-4 h-4 text-[#667781]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats..."
              autoFocus
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
            {items.map(({ conv, peer, title }) => {
              const selected = selectedIds.includes(conv.id);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => toggle(conv.id)}
                  className="w-full px-2 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] rounded-xl transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={title}
                      avatarUrl={peer?.avatarUrl}
                      color={peer?.avatarColor}
                      size="sm"
                      isGroup={conv.type === 'group'}
                      isSelf={conv.type === 'self'}
                    />
                    <span className="text-sm font-medium truncate">{title}</span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-[#00A884] border-[#00A884] text-white'
                        : 'border-[#8696A0]/50'
                    }`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/5">
            <span className="text-xs text-[#667781] dark:text-[#8696A0] font-mono-nums">
              {selectedIds.length} selected
            </span>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => {
                onForward(selectedIds);
                onClose();
              }}
              className="px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] disabled:opacity-45 text-white text-sm font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Forward className="w-4 h-4" />
              <span>Forward</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
