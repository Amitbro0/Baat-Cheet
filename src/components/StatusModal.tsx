import { useEffect, useRef, useState } from 'react';
import { X, Image as ImageIcon, Type, Send, Trash2, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import type { StatusPost, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { formatMessageTime } from '../utils/format';
import { compressImageFile, sanitizeMediaUrl } from '../utils/media';

const STATUS_COLORS = [
  '#008069',
  '#027EB5',
  '#7C3AED',
  '#B45309',
  '#BE185D',
  '#1E293B',
];

interface StatusComposerModalProps {
  onClose: () => void;
  onPublish: (data: {
    kind: 'text' | 'image';
    text?: string;
    bgColor?: string;
    mediaUrl?: string;
    caption?: string;
  }) => void;
}

export function StatusComposerModal({ onClose, onPublish }: StatusComposerModalProps) {
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [fileError, setFileError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError('');
    if (file.size > 12 * 1024 * 1024) {
      setFileError('Image is too large (max 12MB).');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 1080, 520 * 1024);
      setImageUrl(compressed);
      setMode('image');
    } catch {
      setFileError('Could not load that image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'text' && !text.trim()) return;
    if (mode === 'image' && !imageUrl) return;
    onPublish({
      kind: mode,
      text: mode === 'text' ? text.trim() : undefined,
      bgColor: mode === 'text' ? bgColor : undefined,
      mediaUrl: mode === 'image' ? imageUrl || undefined : undefined,
      caption: mode === 'image' && caption.trim() ? caption.trim() : undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 safe-pt safe-pb">
      <div className="w-full max-w-md rounded-2xl bg-[#111B21] text-white shadow-2xl border border-white/10 overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                mode === 'text' ? 'bg-[#00A884] text-white' : 'bg-white/10 text-white/75'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Text</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                mode === 'image' ? 'bg-[#00A884] text-white' : 'bg-white/10 text-white/75'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Photo</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFile}
              className="hidden"
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {fileError && (
            <div className="px-4 py-2 bg-red-500/15 text-red-600 dark:text-red-400 text-xs font-medium text-center">
              {fileError}
            </div>
          )}
          {mode === 'text' ? (
            <div
              style={{ backgroundColor: bgColor }}
              className="h-72 p-6 flex flex-col items-center justify-center transition-colors"
            >
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type a status..."
                maxLength={280}
                rows={4}
                autoFocus
                className="w-full bg-transparent text-white placeholder:text-white/60 text-xl font-medium text-center resize-none focus:outline-none"
              />
            </div>
          ) : (
            <div className="h-72 bg-black flex items-center justify-center relative">
              {imageUrl ? (
                <img src={imageUrl} alt="Status preview" className="max-h-full max-w-full object-contain" />
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm"
                >
                  Choose Photo
                </button>
              )}
            </div>
          )}

          <div className="p-4 flex items-center justify-between gap-3 bg-[#202C33]">
            {mode === 'text' ? (
              <div className="flex items-center gap-1.5">
                {STATUS_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBgColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full border-2 ${
                      bgColor === c ? 'border-white scale-110' : 'border-transparent opacity-75'
                    }`}
                  />
                ))}
              </div>
            ) : (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a caption..."
                maxLength={140}
                className="flex-1 bg-[#2A3942] rounded-xl px-3 py-2 text-xs text-white placeholder:text-[#8696A0] focus:outline-none"
              />
            )}

            <button
              type="submit"
              disabled={(mode === 'text' && !text.trim()) || (mode === 'image' && !imageUrl)}
              className="w-11 h-11 rounded-full bg-[#00A884] hover:bg-[#008f6f] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <Send className="w-5 h-5 ml-0.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface StatusViewerModalProps {
  posts: StatusPost[];
  initialIndex: number;
  currentUserId: string;
  usersMap: Record<string, UserProfile>;
  onMarkViewed: (statusId: string) => void;
  onDeleteStatus: (statusId: string) => void;
  onClose: () => void;
}

export function StatusViewerModal({
  posts,
  initialIndex,
  currentUserId,
  usersMap,
  onMarkViewed,
  onDeleteStatus,
  onClose,
}: StatusViewerModalProps) {
  const [index, setIndex] = useState(initialIndex);
  const current = posts[index];

  useEffect(() => {
    if (!current) {
      onClose();
      return;
    }
    onMarkViewed(current.id);
    const timer = window.setTimeout(() => {
      if (index < posts.length - 1) {
        setIndex((i) => i + 1);
      } else {
        onClose();
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [current?.id, index, posts.length]);

  if (!current) return null;
  const author = usersMap[current.userId];
  const isMine = current.userId === currentUserId;

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center select-none safe-pt safe-pb">
      {/* Progress segments */}
      <div className="absolute top-[calc(0.75rem+var(--safe-top))] inset-x-4 max-w-lg mx-auto flex items-center gap-1.5 z-20">
        {posts.map((p, i) => (
          <div key={p.id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
            <div
              className={`h-full bg-white transition-all ${
                i < index ? 'w-full' : i === index ? 'w-full duration-[6000ms] ease-linear' : 'w-0'
              }`}
            />
          </div>
        ))}
      </div>

      {/* Top Header */}
      <div className="absolute top-[calc(1.75rem+var(--safe-top))] inset-x-4 max-w-lg mx-auto flex items-center justify-between text-white z-20">
        <div className="flex items-center gap-3">
          <Avatar
            name={author?.name || 'User'}
            avatarUrl={author?.avatarUrl}
            color={author?.avatarColor}
            size="sm"
          />
          <div>
            <p className="text-sm font-semibold">
              {isMine ? 'My Status' : author?.name || 'Contact'}
            </p>
            <p className="text-[11px] text-white/75 font-mono-nums">
              {formatMessageTime(current.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isMine && (
            <button
              type="button"
              onClick={() => {
                onDeleteStatus(current.id);
                if (posts.length <= 1) onClose();
              }}
              aria-label="Delete status"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-red-500/80 flex items-center justify-center"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Navigation Arrows */}
      {index > 0 && (
        <button
          type="button"
          onClick={() => setIndex((i) => i - 1)}
          aria-label="Previous status"
          className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}
      {index < posts.length - 1 && (
        <button
          type="button"
          onClick={() => setIndex((i) => i + 1)}
          aria-label="Next status"
          className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}

      {/* Story Canvas */}
      <div
        style={{ backgroundColor: current.kind === 'text' ? current.bgColor || '#008069' : '#000' }}
        className="w-full max-w-lg h-full max-h-[85vh] rounded-2xl overflow-hidden flex items-center justify-center p-8 relative"
      >
        {current.kind === 'text' ? (
          <p className="text-white text-2xl font-semibold text-center leading-relaxed break-words">
            {current.text}
          </p>
        ) : sanitizeMediaUrl(current.mediaUrl) ? (
          <>
            <img
              src={sanitizeMediaUrl(current.mediaUrl)}
              alt="Status"
              className="max-h-full max-w-full object-contain"
            />
            {current.caption && (
              <div className="absolute bottom-6 inset-x-6 bg-black/65 text-white text-sm text-center px-4 py-2 rounded-xl">
                {current.caption}
              </div>
            )}
          </>
        ) : (
          <p className="text-white/70 text-sm">Unsupported media</p>
        )}
      </div>

      {/* View count for own status */}
      {isMine && (
        <div className="absolute bottom-[calc(1.25rem+var(--safe-bottom))] flex items-center gap-1.5 text-white/80 text-xs font-mono-nums">
          <Eye className="w-4 h-4" />
          <span>{Math.max(0, current.viewedBy.length - 1)} views</span>
        </div>
      )}
    </div>
  );
}
