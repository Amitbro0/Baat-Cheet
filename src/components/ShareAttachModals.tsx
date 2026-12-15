import { useEffect, useState } from 'react';
import { MapPin, Search, Send, User, X, Navigation, ShieldAlert } from 'lucide-react';
import type { LocationData, SharedContactData, UserProfile } from '../types';
import { Avatar } from './Avatar';

/* ================= Location Share Modal ================= */
interface LocationShareModalProps {
  onClose: () => void;
  onSendLocation: (loc: LocationData) => void;
}

export function LocationShareModal({ onClose, onSendLocation }: LocationShareModalProps) {
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [loadingGps, setLoadingGps] = useState(true);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const fetchGps = () => {
    if (!navigator.geolocation) {
      setLoadingGps(false);
      setGpsError('GPS is not available on this device. Enter a place name below.');
      return;
    }
    setLoadingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setLoadingGps(false);
      },
      () => {
        setLoadingGps(false);
        setGpsError('Location permission blocked. You can still type a place or address below.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  useEffect(() => {
    fetchGps();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lat === null && !label.trim() && !address.trim()) return;
    onSendLocation({
      lat: lat ?? 28.6139,
      lng: lng ?? 77.209,
      label: label.trim() || (lat !== null ? 'Current Location' : address.trim()),
      address:
        address.trim() ||
        (lat !== null ? `${lat.toFixed(5)}, ${lng!.toFixed(5)}` : 'Shared place'),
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
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 overflow-hidden max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-5 h-5" />
            <h3 className="text-base font-semibold">Share Location</h3>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-4 rounded-xl bg-[#F0F2F5] dark:bg-[#2A3942] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#00A884]/15 text-[#00A884] flex items-center justify-center shrink-0">
                <Navigation className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {loadingGps
                    ? 'Detecting GPS location...'
                    : lat !== null
                    ? 'GPS Location Ready'
                    : 'Manual Location'}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696A0] font-mono-nums truncate">
                  {lat !== null
                    ? `${lat.toFixed(5)}, ${lng!.toFixed(5)}`
                    : gpsError || 'Type place name below'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchGps}
              className="px-2.5 py-1.5 rounded-lg bg-[#00A884]/15 text-[#008069] dark:text-[#25D366] text-xs font-semibold shrink-0"
            >
              Refresh
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                Place Name (optional)
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Home, Office, Cafe"
                maxLength={80}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#00A884]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#667781] dark:text-[#8696A0] mb-1">
                Address / Landmark
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Enter street, area, or landmark..."
                maxLength={140}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#00A884]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#3B4A54] dark:text-[#AEBAC1] hover:bg-[#E1E8EE] dark:hover:bg-[#32434E]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={lat === null && !label.trim() && !address.trim()}
              className="px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              <span>Send Location</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ================= Contact Share Modal ================= */
interface ContactShareModalProps {
  contacts: UserProfile[];
  onClose: () => void;
  onSelectContact: (contact: SharedContactData) => void;
}

export function ContactShareModal({
  contacts,
  onClose,
  onSelectContact,
}: ContactShareModalProps) {
  const [query, setQuery] = useState('');

  const filtered = contacts.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.handle.toLowerCase().includes(q)
    );
  });

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 overflow-hidden flex flex-col max-h-[calc(100dvh-2rem)]"
      >
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202C33] text-white flex items-center justify-between border-b border-black/10 dark:border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <User className="w-5 h-5" />
            <h3 className="text-base font-semibold">Share Contact</h3>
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

        <div className="p-3 border-b border-black/5 dark:border-white/5 shrink-0">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F2F5F7] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10">
            <Search className="w-4 h-4 text-[#667781]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contact name, @username or mobile..."
              autoFocus
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
          {filtered.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#667781] dark:text-[#8696A0]">
              No contacts found to share.
            </p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectContact({
                    userId: c.id,
                    name: c.name,
                    handle: c.handle,
                    code: c.code,
                    about: c.about,
                    avatarColor: c.avatarColor,
                    avatarUrl: c.avatarUrl,
                  });
                  onClose();
                }}
                className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[#F5F6F6] dark:hover:bg-[#182229] text-left transition-colors"
              >
                <Avatar
                  name={c.name}
                  avatarUrl={c.avatarUrl}
                  color={c.avatarColor}
                  size="md"
                  online={c.online}
                  showOnline
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{c.name}</p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0] font-mono-nums truncate">
                    {c.code}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-lg bg-[#00A884]/15 text-[#008069] dark:text-[#25D366] text-xs font-semibold">
                  Send
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ================= View Once Protected Viewer Modal ================= */
interface ViewOnceViewerModalProps {
  senderName: string;
  kind: 'image' | 'video';
  mediaUrl: string;
  caption?: string;
  onConsumed: () => void;
}

export function ViewOnceViewerModal({
  senderName,
  kind,
  mediaUrl,
  caption,
  onConsumed,
}: ViewOnceViewerModalProps) {
  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-50 bg-black text-white flex flex-col select-none safe-pt safe-pb"
    >
      <div className="px-4 py-4 flex items-center justify-between bg-gradient-to-b from-black/85 to-transparent">
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-full border-2 border-dashed border-[#25D366] text-[#25D366] text-xs font-bold flex items-center justify-center">
            1
          </span>
          <div>
            <p className="text-sm font-semibold">{senderName}</p>
            <p className="text-[11px] text-[#25D366] flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" />
              <span>View once — disappears when closed</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onConsumed}
          aria-label="Close and expire media"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
        {kind === 'video' ? (
          <video
            src={mediaUrl}
            controls
            controlsList="nodownload"
            autoPlay
            playsInline
            className="max-w-full max-h-[78vh] rounded-xl bg-black"
          />
        ) : (
          <img
            src={mediaUrl}
            alt="View once media"
            draggable={false}
            className="max-w-full max-h-[78vh] rounded-xl object-contain pointer-events-none"
          />
        )}
      </div>

      {caption && (
        <div className="px-6 py-4 text-center bg-gradient-to-t from-black/85 to-transparent">
          <p className="text-sm text-white/95 max-w-xl mx-auto">{caption}</p>
        </div>
      )}
    </div>
  );
}
