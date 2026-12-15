import { useState } from 'react';
import { X, Users, Check } from 'lucide-react';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';

interface NewGroupModalProps {
  contacts: UserProfile[];
  onClose: () => void;
  onCreateGroup: (name: string, memberIds: string[]) => void;
}

export function NewGroupModal({ contacts, onClose, onCreateGroup }: NewGroupModalProps) {
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) {
      setError('Please enter a group name.');
      return;
    }
    onCreateGroup(groupName.trim(), selectedIds);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col">
        <div className="bg-[#008069] dark:bg-[#202C33] text-white px-5 py-4 flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5" />
            <h3 className="text-base font-semibold">New Group</h3>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1.5">
              Group Subject
            </label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => {
                setGroupName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Family, Weekend Trip, Project Team"
              maxLength={50}
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#00A884]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#667781] dark:text-[#8696A0]">
                Add Participants
              </span>
              <span className="text-xs text-[#00A884] font-medium font-mono-nums">
                {selectedIds.length} selected
              </span>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-black/5 dark:divide-white/5 rounded-xl border border-black/5 dark:border-white/10">
              {contacts.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#667781] dark:text-[#8696A0]">
                  No other users online yet. Create the group now and share its group code!
                </div>
              ) : (
                contacts.map((user) => {
                  const selected = selectedIds.includes(user.id);
                  return (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => toggleMember(user.id)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] transition-colors text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={user.name}
                          avatarUrl={user.avatarUrl}
                          color={user.avatarColor}
                          size="sm"
                          online={user.online}
                          showOnline
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{user.name}</p>
                          <p className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                            {user.about}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          selected
                            ? 'bg-[#00A884] border-[#00A884] text-white'
                            : 'border-[#8696A0]/50'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#3B4A54] dark:text-[#AEBAC1] hover:bg-[#E1E8EE] dark:hover:bg-[#32434E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-sm font-semibold transition-colors"
            >
              Create Group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
