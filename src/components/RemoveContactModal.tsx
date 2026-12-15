import { UserMinus, Ban } from 'lucide-react';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';

interface RemoveContactModalProps {
  contact: UserProfile;
  onRemoveFromMyList: () => void;
  onBlockAndRemove: () => void;
  onCancel: () => void;
}

export function RemoveContactModal({
  contact,
  onRemoveFromMyList,
  onBlockAndRemove,
  onCancel,
}: RemoveContactModalProps) {
  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#233138] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 p-6 space-y-5"
      >
        <div className="flex items-center gap-3.5">
          <Avatar
            name={contact.name}
            avatarUrl={contact.avatarUrl}
            color={contact.avatarColor}
            size="md"
            online={contact.online}
            showOnline
          />
          <div className="min-w-0">
            <h3 className="text-base font-semibold truncate">Remove {contact.name}?</h3>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] font-mono-nums truncate">
              {contact.code} · {contact.online ? 'Online now' : 'Offline'}
            </p>
          </div>
        </div>

        <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] leading-relaxed">
          Choose whether to remove this person from your list or block them. Their own account and chat history remain safe.
        </p>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onRemoveFromMyList}
            className="w-full py-2.5 px-4 rounded-xl bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 hover:bg-[#DFE7EC] dark:hover:bg-white/10 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <UserMinus className="w-4 h-4 text-[#00A884]" />
            <span>Remove from my contacts &amp; chats</span>
          </button>

          <button
            type="button"
            onClick={onBlockAndRemove}
            className="w-full py-2.5 px-4 rounded-xl bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Ban className="w-4 h-4" />
            <span>Block &amp; remove contact</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2 px-4 rounded-xl border border-[#D4DDE4] dark:border-white/10 text-[#008069] dark:text-[#25D366] hover:bg-[#00A884]/10 text-sm font-medium transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
