import { Trash2 } from 'lucide-react';

interface MessageDeleteModalProps {
  count: number;
  canDeleteForEveryone: boolean;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
  onCancel: () => void;
}

export function MessageDeleteModal({
  count,
  canDeleteForEveryone,
  onDeleteForMe,
  onDeleteForEveryone,
  onCancel,
}: MessageDeleteModalProps) {
  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#233138] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold">
              Delete {count > 1 ? `${count} messages` : 'message'}?
            </h3>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] mt-1 leading-relaxed">
              {canDeleteForEveryone
                ? 'You can delete for everyone in this chat or remove it only from your device.'
                : 'This will remove the message only from your chat view.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          {canDeleteForEveryone && (
            <button
              type="button"
              onClick={onDeleteForEveryone}
              className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors text-center"
            >
              Delete for everyone
            </button>
          )}
          <button
            type="button"
            onClick={onDeleteForMe}
            className="w-full py-2.5 px-4 rounded-xl bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 hover:bg-[#DFE7EC] dark:hover:bg-white/10 text-[#111B21] dark:text-[#E9EDEF] text-sm font-medium transition-colors text-center"
          >
            Delete for me
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 px-4 rounded-xl border border-[#D4DDE4] dark:border-white/10 text-[#008069] dark:text-[#25D366] hover:bg-[#00A884]/10 text-sm font-medium transition-colors text-center"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
