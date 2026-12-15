import { useState } from 'react';
import { BarChart3, Plus, Trash2, X } from 'lucide-react';
import type { PollData } from '../types';

interface PollModalProps {
  onClose: () => void;
  onCreatePoll: (poll: PollData) => void;
}

export function PollModal({ onClose, onCreatePoll }: PollModalProps) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(true);
  const [error, setError] = useState('');

  const handleOptionChange = (idx: number, val: string) => {
    const next = [...options];
    next[idx] = val;
    if (idx === next.length - 1 && val.trim() && next.length < 8) {
      next.push('');
    }
    setOptions(next);
    if (error) setError('');
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions(options.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    const validOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!q) {
      setError('Please enter a poll question.');
      return;
    }
    if (validOpts.length < 2) {
      setError('Add at least 2 options for the poll.');
      return;
    }

    onCreatePoll({
      question: q,
      allowMultiple,
      options: validOpts.map((text, i) => ({
        id: `opt_${i}_${crypto.randomUUID().slice(0, 6)}`,
        text,
        voterIds: [],
      })),
    });
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col"
      >
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5" />
            <h3 className="text-base font-semibold">Create Poll</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
              Question
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ask a question..."
              maxLength={180}
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#00A884]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0]">
              Options
            </label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  placeholder={`Option ${idx + 1}`}
                  maxLength={100}
                  className="flex-1 px-3.5 py-2 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#00A884]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    aria-label="Remove option"
                    className="w-8 h-8 rounded-full hover:bg-red-500/10 text-[#667781] hover:text-red-500 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            {options.length < 8 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ''])}
                className="text-xs font-medium text-[#00A884] flex items-center gap-1 pt-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add option</span>
              </button>
            )}
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-sm font-medium">Allow multiple answers</span>
            <input
              type="checkbox"
              checked={allowMultiple}
              onChange={(e) => setAllowMultiple(e.target.checked)}
              className="w-4 h-4 accent-[#00A884]"
            />
          </label>

          {error && <p className="text-xs text-red-500 font-medium">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#3B4A54] dark:text-[#AEBAC1] hover:bg-[#E1E8EE] dark:hover:bg-[#32434E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-sm font-semibold"
            >
              Send Poll
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
