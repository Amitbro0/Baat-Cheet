import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Phone,
  PhoneOff,
  Minimize2,
  Maximize2,
  SwitchCamera,
  AlertCircle,
  MonitorUp,
  MonitorOff,
  Volume2,
  Volume1,
  Pause,
  Play,
  MoreHorizontal,
  MessageSquare,
  Send,
  Lock,
  Disc,
  Square,
  ArrowLeftRight,
  Headphones,
  X,
  SignalHigh,
  SignalMedium,
  SignalLow,
} from 'lucide-react';
import type { ChatMessage, PeerMediaState, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { formatCallDuration, formatMessageTime } from '../utils/format';

export interface ActiveCallUIState {
  status: 'incoming' | 'outgoing' | 'connecting' | 'connected';
  callId: string;
  conversationId: string;
  callType: 'audio' | 'video';
  peerUsers: UserProfile[];
  title: string;
  isGroup: boolean;
}

export interface CallReactionItem {
  id: string;
  emoji: string;
  senderName: string;
}

interface CallOverlayProps {
  callState: ActiveCallUIState;
  currentUserId: string;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  peerMediaStates: Record<string, PeerMediaState>;
  audioMuted: boolean;
  videoOff: boolean;
  screenSharing: boolean;
  onHold: boolean;
  speakerMode: 'speaker' | 'normal';
  audioDevices: MediaDeviceInfo[];
  selectedSinkId: string;
  callQuality: 'good' | 'fair' | 'poor';
  callQualityLabel?: string;
  durationSec: number;
  minimized: boolean;
  mediaWarning: string | null;
  isRecording: boolean;
  recordingSec: number;
  reactions: CallReactionItem[];
  messages: ChatMessage[];
  onAccept: (audioOnly?: boolean) => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onToggleHold: () => void;
  onToggleSpeaker: () => void;
  onSelectSinkId: (deviceId: string) => void;
  onSwitchCamera: () => void;
  onToggleMinimize: () => void;
  onToggleRecording: () => void;
  onSendReaction: (emoji: string) => void;
  onSendQuickMessage: (text: string) => void;
  onOpenPermissionGuide?: () => void;
}

const CALL_REACTIONS = ['👍', '❤️', '😂', '👏', '🔥', '🎉'];

function useAudioLevel(stream: MediaStream | null, active: boolean): number {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!stream || !active || stream.getAudioTracks().length === 0) {
      setLevel(0);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let ctx: AudioContext | null = null;

    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (cancelled) return;
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
        setLevel(Math.min(100, Math.round((avg / 90) * 100)));
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      setLevel(0);
    }

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (ctx) ctx.close().catch(() => {});
    };
  }, [stream, active]);

  return level;
}

function VideoElement({
  stream,
  muted = false,
  mirror = false,
  className = '',
}: {
  stream: MediaStream;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirror ? '-scale-x-100' : ''} ${className}`}
    />
  );
}

function AudioElement({
  stream,
  speakerMode,
  selectedSinkId,
  mutedByHold,
}: {
  stream: MediaStream;
  speakerMode: 'speaker' | 'normal';
  selectedSinkId: string;
  mutedByHold: boolean;
}) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  useEffect(() => {
    const el = ref.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el) return;

    el.muted = mutedByHold;
    el.volume = mutedByHold ? 0 : speakerMode === 'speaker' ? 1.0 : selectedSinkId ? 0.9 : 0.45;

    if (typeof el.setSinkId === 'function') {
      el.setSinkId(selectedSinkId || 'default').catch(() => {});
    }
  }, [speakerMode, selectedSinkId, mutedByHold]);

  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

export function CallOverlay({
  callState,
  currentUserId,
  localStream,
  remoteStreams,
  peerMediaStates,
  audioMuted,
  videoOff,
  screenSharing,
  onHold,
  speakerMode,
  audioDevices,
  selectedSinkId,
  callQuality,
  callQualityLabel,
  durationSec,
  minimized,
  mediaWarning,
  isRecording,
  recordingSec,
  reactions,
  messages,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleVideo,
  onToggleScreenShare,
  onToggleHold,
  onToggleSpeaker,
  onSelectSinkId,
  onSwitchCamera,
  onToggleMinimize,
  onToggleRecording,
  onSendReaction,
  onSendQuickMessage,
  onOpenPermissionGuide,
}: CallOverlayProps) {
  const [showMoreTray, setShowMoreTray] = useState(false);
  const [showInCallChat, setShowInCallChat] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [swapSelfMain, setSwapSelfMain] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const remoteEntries = Object.entries(remoteStreams);
  const primaryPeer = callState.peerUsers[0];
  const hasLocalVideo = Boolean(
    localStream &&
      localStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
      (!videoOff || screenSharing)
  );

  const firstRemoteStream = remoteEntries[0]?.[1] || null;
  const localAudioLevel = useAudioLevel(localStream, !audioMuted && !onHold);
  const remoteAudioLevel = useAudioLevel(firstRemoteStream, !onHold && callState.status === 'connected');

  useEffect(() => {
    if (showInCallChat) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, showInCallChat]);

  const statusText = useMemo(() => {
    if (callState.status === 'incoming') {
      return callState.callType === 'video' ? 'Incoming video call' : 'Incoming voice call';
    }
    if (callState.status === 'outgoing') return 'Ringing...';
    if (callState.status === 'connecting') return 'Connecting...';
    if (onHold) return `On Hold · ${formatCallDuration(durationSec)}`;
    return formatCallDuration(durationSec);
  }, [callState.status, callState.callType, onHold, durationSec]);

  const handleQuickChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickText.trim();
    if (!trimmed) return;
    onSendQuickMessage(trimmed);
    setQuickText('');
  };

  // Minimized floating PiP widget
  if (minimized && callState.status !== 'incoming') {
    const firstRemote = remoteEntries[0];
    const firstPeerUser = firstRemote
      ? callState.peerUsers.find((u) => u.id === firstRemote[0]) || primaryPeer
      : primaryPeer;
    const firstPeerState = firstRemote ? peerMediaStates[firstRemote[0]] : undefined;
    const firstRemoteHasVideo =
      firstRemote &&
      firstRemote[1].getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
      (!firstPeerState?.videoOff || firstPeerState?.screenSharing);

    return (
      <>
        {remoteEntries.map(([uid, stream]) => (
          <AudioElement
            key={uid}
            stream={stream}
            speakerMode={speakerMode}
            selectedSinkId={selectedSinkId}
            mutedByHold={onHold || Boolean(peerMediaStates[uid]?.onHold)}
          />
        ))}
        <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 w-76 rounded-2xl bg-[#111B21] text-white shadow-2xl border border-white/15 overflow-hidden">
          <div className="relative h-40 bg-[#0B141A] flex items-center justify-center">
            {firstRemoteHasVideo ? (
              <VideoElement
                stream={firstRemote[1]}
                muted
                className={`w-full h-full ${
                  firstPeerState?.screenSharing ? 'object-contain bg-black' : 'object-cover'
                }`}
              />
            ) : screenSharing && localStream ? (
              <VideoElement
                stream={localStream}
                muted
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Avatar
                  name={firstPeerUser?.name || callState.title}
                  avatarUrl={firstPeerUser?.avatarUrl}
                  color={firstPeerUser?.avatarColor}
                  size="lg"
                />
              </div>
            )}

            {screenSharing && (
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#00A884] text-[10px] font-semibold flex items-center gap-1">
                <MonitorUp className="w-3 h-3" />
                Sharing
              </span>
            )}

            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 py-2.5 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{callState.title}</p>
                <p className="text-[11px] text-[#25D366] font-mono-nums">{statusText}</p>
              </div>
              <button
                type="button"
                onClick={onToggleMinimize}
                aria-label="Expand call"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-around py-2.5 px-3 bg-[#202C33]">
            <button
              type="button"
              onClick={onToggleSpeaker}
              aria-label={speakerMode === 'speaker' ? 'Switch to normal earpiece' : 'Turn speaker on'}
              title={speakerMode === 'speaker' ? 'Speaker On' : 'Normal / Earpiece'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                speakerMode === 'speaker'
                  ? 'bg-white text-[#111B21]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {speakerMode === 'speaker' ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <Volume1 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={audioMuted ? 'Unmute' : 'Mute'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                audioMuted ? 'bg-white text-[#111B21]' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {audioMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleScreenShare}
              aria-label={screenSharing ? 'Stop screen share' : 'Share screen'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                screenSharing
                  ? 'bg-[#00A884] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {screenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onEnd}
              aria-label="End call"
              className="w-9 h-9 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      </>
    );
  }

  // Incoming Call Screen (WhatsApp Style with Pre-Answer Speaker / Normal Mode Choice)
  if (callState.status === 'incoming') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center wa-call-bg backdrop-blur-md p-4 safe-pt safe-pb overflow-y-auto">
        <div className="w-full max-w-sm rounded-3xl bg-[#111B21]/95 border border-white/10 text-white p-7 flex flex-col items-center text-center shadow-2xl">
          <div className="flex items-center gap-1.5 text-[11px] text-[#8696A0] mb-5">
            <Lock className="w-3 h-3 text-[#25D366]" />
            <span>End-to-end encrypted</span>
          </div>

          <div className="relative mb-5">
            <div className="absolute -inset-4 rounded-full bg-[#00A884]/20 animate-ping" />
            <div className="absolute -inset-2 rounded-full bg-[#00A884]/30 animate-pulse" />
            <Avatar
              name={primaryPeer?.name || callState.title}
              avatarUrl={primaryPeer?.avatarUrl}
              color={primaryPeer?.avatarColor}
              size="xl"
              isGroup={callState.isGroup}
            />
          </div>

          <h2 className="text-2xl font-bold tracking-tight mb-1">{callState.title}</h2>
          <p className="text-sm text-[#25D366] font-medium mb-6">{statusText}</p>

          {/* Speaker vs Normal Mode Selector BEFORE answering */}
          <div className="w-full mb-7">
            <p className="text-[11px] text-[#8696A0] mb-2">Answer audio output mode</p>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#202C33] border border-white/5">
              <button
                type="button"
                onClick={() => {
                  if (speakerMode !== 'normal') onToggleSpeaker();
                }}
                className={`py-2 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                  speakerMode === 'normal'
                    ? 'bg-[#00A884] text-white shadow-sm'
                    : 'text-[#AEBAC1] hover:text-white'
                }`}
              >
                <Volume1 className="w-4 h-4" />
                <span>Normal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (speakerMode !== 'speaker') onToggleSpeaker();
                }}
                className={`py-2 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                  speakerMode === 'speaker'
                    ? 'bg-[#00A884] text-white shadow-sm'
                    : 'text-[#AEBAC1] hover:text-white'
                }`}
              >
                <Volume2 className="w-4 h-4" />
                <span>Speaker</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center gap-6 w-full">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onReject}
                aria-label="Decline call"
                className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
              <span className="text-xs text-[#AEBAC1]">Decline</span>
            </div>

            {callState.callType === 'video' && (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAccept(true)}
                  aria-label="Accept voice only"
                  className="w-14 h-14 rounded-full bg-[#2A3942] hover:bg-[#374854] text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
                >
                  <Phone className="w-6 h-6" />
                </button>
                <span className="text-xs text-[#AEBAC1]">Voice Only</span>
              </div>
            )}

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => onAccept(false)}
                aria-label="Accept call"
                className="w-16 h-16 rounded-full bg-[#00A884] hover:bg-[#02b992] text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
              >
                {callState.callType === 'video' ? (
                  <Video className="w-7 h-7" />
                ) : (
                  <Phone className="w-7 h-7" />
                )}
              </button>
              <span className="text-xs text-[#AEBAC1]">Accept</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Determine whether stage is showing any video/screen
  const anyRemoteVideo = remoteEntries.some(([uid, s]) => {
    const st = peerMediaStates[uid];
    return (
      s.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
      (!st?.videoOff || st?.screenSharing)
    );
  });
  const isVisualStage = anyRemoteVideo || hasLocalVideo || screenSharing;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col text-white select-none overflow-hidden ${
        isVisualStage ? 'bg-[#0B141A]' : 'wa-call-bg'
      }`}
    >
      {/* Hidden Audio Elements for every remote peer */}
      {remoteEntries.map(([uid, stream]) => (
        <AudioElement
          key={uid}
          stream={stream}
          speakerMode={speakerMode}
          selectedSinkId={selectedSinkId}
          mutedByHold={onHold || Boolean(peerMediaStates[uid]?.onHold)}
        />
      ))}

      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between px-4 sm:px-6 py-3.5 safe-pt bg-gradient-to-b from-black/80 via-black/40 to-transparent">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label="Minimize call"
            title="Minimize to PiP"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <Minimize2 className="w-5 h-5" />
          </button>

          {isRecording && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/90 text-[11px] font-mono-nums font-semibold">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span>REC {formatCallDuration(recordingSec)}</span>
            </div>
          )}
        </div>

        <div className="text-center min-w-0 px-3">
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#8696A0] mb-0.5">
            <Lock className="w-3 h-3 text-[#25D366]" />
            <span>End-to-end encrypted</span>
          </div>
          <h2 className="text-base sm:text-lg font-semibold truncate">{callState.title}</h2>
          <div className="flex items-center justify-center gap-2 mt-0.5">
            <span
              className={`text-xs sm:text-sm font-mono-nums ${
                onHold ? 'text-amber-400 font-semibold' : 'text-[#25D366]'
              }`}
            >
              {statusText}
            </span>
            {callState.status === 'connected' && (
              <span
                title={`Adaptive Quality: ${callQualityLabel || callQuality}`}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-medium text-[#E9EDEF]"
              >
                {callQuality === 'good' ? (
                  <SignalHigh className="w-3 h-3 text-[#25D366]" />
                ) : callQuality === 'fair' ? (
                  <SignalMedium className="w-3 h-3 text-amber-400" />
                ) : (
                  <SignalLow className="w-3 h-3 text-red-400" />
                )}
                {callQualityLabel && <span>{callQualityLabel}</span>}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-medium text-[#E9EDEF]">
              {speakerMode === 'speaker' ? 'Speaker' : 'Normal'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {remoteEntries.length === 1 && localStream && (hasLocalVideo || anyRemoteVideo) && (
            <button
              type="button"
              onClick={() => setSwapSelfMain((v) => !v)}
              aria-label="Swap video views"
              title="Swap self & peer view"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onSwitchCamera}
            aria-label="Switch camera"
            title="Flip camera"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <SwitchCamera className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Screen Sharing Active Banner */}
      {screenSharing && (
        <div className="relative z-20 mx-auto mb-1 px-4 py-1.5 rounded-full bg-[#00A884] text-white text-xs font-semibold flex items-center gap-3 shadow-lg">
          <div className="flex items-center gap-1.5">
            <MonitorUp className="w-3.5 h-3.5" />
            <span>You are sharing your screen</span>
          </div>
          <button
            type="button"
            onClick={onToggleScreenShare}
            className="px-2.5 py-0.5 rounded-full bg-black/25 hover:bg-black/40 text-[11px] font-semibold transition-colors"
          >
            Stop
          </button>
        </div>
      )}

      {/* Hold Banner */}
      {onHold && (
        <div className="relative z-20 mx-auto mb-1 px-4 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-medium flex items-center gap-2">
          <Pause className="w-3.5 h-3.5" />
          <span>Call is on hold — mic & audio paused</span>
          <button
            type="button"
            onClick={onToggleHold}
            className="underline font-semibold ml-1"
          >
            Resume
          </button>
        </div>
      )}

      {/* Warning banner if camera/mic had a fallback */}
      {mediaWarning && (
        <div className="relative z-20 mx-auto max-w-md px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-100 text-xs flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{mediaWarning}</span>
          </div>
          {onOpenPermissionGuide && (
            <button
              type="button"
              onClick={onOpenPermissionGuide}
              className="px-2.5 py-1 rounded-lg bg-amber-400 text-[#111B21] font-semibold text-[11px] shrink-0 hover:bg-amber-300"
            >
              Allow / Guide
            </button>
          )}
        </div>
      )}

      {/* Main Video / Audio / Screen Stage */}
      <div
        onClick={() => {
          if (showMoreTray) setShowMoreTray(false);
        }}
        className="relative flex-1 flex items-center justify-center overflow-hidden p-3 sm:p-5"
      >
        {/* Floating Reactions Overlay */}
        <div className="pointer-events-none absolute bottom-10 left-8 z-30 flex flex-col gap-2">
          {reactions.map((r) => (
            <div
              key={r.id}
              className="animate-float-reaction flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/10 shadow-lg"
            >
              <span className="text-2xl leading-none">{r.emoji}</span>
              <span className="text-[11px] font-medium text-white/90">{r.senderName}</span>
            </div>
          ))}
        </div>

        {remoteEntries.length === 0 ? (
          // Ringing / Connecting Stage
          <div className="flex flex-col items-center text-center gap-5">
            <div className="relative">
              <div className="absolute -inset-5 rounded-full border border-[#00A884]/25 animate-ping" />
              <div
                style={{
                  transform: `scale(${1 + Math.min(0.18, localAudioLevel / 350)})`,
                }}
                className="w-40 h-40 rounded-full bg-[#00A884]/15 flex items-center justify-center transition-transform duration-100 ring-2 ring-[#00A884]/40"
              >
                <Avatar
                  name={primaryPeer?.name || callState.title}
                  avatarUrl={primaryPeer?.avatarUrl}
                  color={primaryPeer?.avatarColor}
                  size="xl"
                  isGroup={callState.isGroup}
                />
              </div>
            </div>
            <div>
              <p className="text-2xl font-semibold tracking-tight">{callState.title}</p>
              <p className="text-sm text-[#8696A0] mt-1">{statusText}</p>
            </div>
          </div>
        ) : remoteEntries.length === 1 ? (
          // 1-on-1 Stage (supports Screen Share + Swap Self/Peer)
          (() => {
            const [peerId, remoteStream] = remoteEntries[0];
            const peerUser = callState.peerUsers.find((u) => u.id === peerId) || primaryPeer;
            const peerState = peerMediaStates[peerId];
            const remoteHasVideo =
              remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
              (!peerState?.videoOff || peerState?.screenSharing);

            const mainIsLocal = swapSelfMain && Boolean(localStream);
            const mainStream = mainIsLocal ? localStream! : remoteStream;
            const mainShowsVideo = mainIsLocal ? hasLocalVideo : remoteHasVideo;
            const mainIsScreen = mainIsLocal ? screenSharing : Boolean(peerState?.screenSharing);

            return (
              <div className="relative w-full h-full max-w-5xl rounded-2xl overflow-hidden bg-[#111B21]/85 border border-white/10 flex items-center justify-center shadow-2xl">
                {mainShowsVideo ? (
                  <VideoElement
                    stream={mainStream}
                    muted
                    mirror={mainIsLocal && !screenSharing}
                    className={`w-full h-full ${
                      mainIsScreen ? 'object-contain bg-black' : 'object-cover'
                    }`}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-4">
                    <div
                      style={{
                        boxShadow:
                          remoteAudioLevel > 12 && !peerState?.audioMuted && !onHold
                            ? `0 0 0 ${Math.min(18, 4 + remoteAudioLevel / 6)}px rgba(0, 168, 132, 0.3)`
                            : 'none',
                      }}
                      className="rounded-full transition-shadow duration-150"
                    >
                      <Avatar
                        name={peerUser?.name || callState.title}
                        avatarUrl={peerUser?.avatarUrl}
                        color={peerUser?.avatarColor}
                        size="xl"
                      />
                    </div>
                    <div className="text-center">
                      <p className="text-xl font-semibold">{peerUser?.name || callState.title}</p>
                      <p className="text-xs text-[#8696A0] mt-1">
                        {peerState?.onHold
                          ? 'Peer placed call on hold'
                          : peerState?.videoOff
                          ? 'Camera off · Voice active'
                          : 'HD Voice Call'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Peer Status Pills */}
                <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2">
                  {peerState?.screenSharing && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#00A884]/90 backdrop-blur-xs text-xs font-semibold text-white">
                      <MonitorUp className="w-3.5 h-3.5" />
                      <span>{peerUser?.name || 'Peer'} is sharing screen</span>
                    </div>
                  )}
                  {peerState?.onHold && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/90 text-xs font-semibold text-black">
                      <Pause className="w-3.5 h-3.5" />
                      <span>On Hold</span>
                    </div>
                  )}
                  {peerState?.audioMuted && !peerState?.onHold && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-xs text-xs text-white">
                      <MicOff className="w-3.5 h-3.5 text-red-400" />
                      <span>{peerUser?.name || 'Peer'} muted</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          // Group Mesh Grid
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-5xl h-full max-h-[75vh]">
            {remoteEntries.map(([peerId, stream]) => {
              const peerUser = callState.peerUsers.find((u) => u.id === peerId);
              const peerState = peerMediaStates[peerId];
              const showPeerVideo =
                stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
                (!peerState?.videoOff || peerState?.screenSharing);

              return (
                <div
                  key={peerId}
                  className="relative rounded-2xl overflow-hidden bg-[#111B21] border border-white/10 flex items-center justify-center"
                >
                  {showPeerVideo ? (
                    <VideoElement
                      stream={stream}
                      muted
                      className={`w-full h-full ${
                        peerState?.screenSharing ? 'object-contain bg-black' : 'object-cover'
                      }`}
                    />
                  ) : (
                    <Avatar
                      name={peerUser?.name || 'Member'}
                      avatarUrl={peerUser?.avatarUrl}
                      color={peerUser?.avatarColor}
                      size="lg"
                    />
                  )}
                  <div className="absolute bottom-3 left-3 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/65 text-xs">
                    <span>{peerUser?.name || 'Member'}</span>
                    {peerState?.screenSharing && <MonitorUp className="w-3.5 h-3.5 text-[#25D366]" />}
                    {peerState?.audioMuted && <MicOff className="w-3.5 h-3.5 text-red-400" />}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Self / Swapped PiP Card */}
        {localStream && (hasLocalVideo || remoteEntries.length === 1) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (remoteEntries.length === 1) setSwapSelfMain((v) => !v);
            }}
            title={remoteEntries.length === 1 ? 'Tap to swap view' : undefined}
            className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 w-28 h-40 sm:w-36 sm:h-48 rounded-2xl overflow-hidden bg-[#202C33] border-2 border-white/25 shadow-2xl flex items-center justify-center group"
          >
            {(() => {
              if (swapSelfMain && remoteEntries.length === 1) {
                const [peerId, rStream] = remoteEntries[0];
                const peerUser = callState.peerUsers.find((u) => u.id === peerId) || primaryPeer;
                const peerState = peerMediaStates[peerId];
                const rHasVideo =
                  rStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
                  (!peerState?.videoOff || peerState?.screenSharing);
                return rHasVideo ? (
                  <VideoElement
                    stream={rStream}
                    muted
                    className={`w-full h-full ${
                      peerState?.screenSharing ? 'object-contain bg-black' : 'object-cover'
                    }`}
                  />
                ) : (
                  <Avatar
                    name={peerUser?.name || 'Peer'}
                    avatarUrl={peerUser?.avatarUrl}
                    color={peerUser?.avatarColor}
                    size="md"
                  />
                );
              }

              return hasLocalVideo ? (
                <VideoElement
                  stream={localStream}
                  muted
                  mirror={!screenSharing}
                  className={`w-full h-full ${
                    screenSharing ? 'object-contain bg-black' : 'object-cover'
                  }`}
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-[#8696A0]">
                  <VideoOff className="w-5 h-5" />
                  <span className="text-[11px]">You</span>
                </div>
              );
            })()}

            {audioMuted && !swapSelfMain && (
              <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/70 flex items-center justify-center">
                <MicOff className="w-3.5 h-3.5 text-red-400" />
              </div>
            )}
            {screenSharing && !swapSelfMain && (
              <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#00A884] text-[9px] font-semibold">
                Screen
              </div>
            )}
          </button>
        )}

        {/* In-Call Slide-Over Quick Chat Drawer */}
        {showInCallChat && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-y-3 right-3 sm:right-5 z-30 w-80 max-w-[calc(100%-1.5rem)] rounded-2xl bg-[#111B21]/95 backdrop-blur-md border border-white/15 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#25D366]" />
                <span className="text-sm font-semibold">In-Call Chat</span>
              </div>
              <button
                type="button"
                onClick={() => setShowInCallChat(false)}
                aria-label="Close in-call chat"
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-[#AEBAC1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {messages.slice(-30).map((m) => {
                if (m.kind === 'call' || m.deleted) return null;
                const mine = m.senderId === currentUserId;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] px-3 py-1.5 rounded-xl text-xs ${
                        mine
                          ? 'bg-[#005C4B] text-white'
                          : 'bg-[#202C33] text-[#E9EDEF]'
                      }`}
                    >
                      {!mine && (
                        <p className="text-[10px] font-semibold text-[#25D366] mb-0.5">
                          {m.senderName}
                        </p>
                      )}
                      <p className="break-words">
                        {m.text || (m.kind === 'image' ? 'Photo' : m.kind === 'audio' ? 'Voice note' : m.fileName || 'File')}
                      </p>
                      <p className="text-[9px] text-white/60 text-right mt-0.5 font-mono-nums">
                        {formatMessageTime(m.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleQuickChatSubmit}
              className="p-2.5 border-t border-white/10 flex items-center gap-2"
            >
              <input
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 px-3 py-2 rounded-xl bg-[#202C33] text-xs text-white placeholder:text-[#8696A0] focus:outline-none focus:ring-1 focus:ring-[#00A884]"
              />
              <button
                type="submit"
                disabled={!quickText.trim()}
                aria-label="Send message"
                className="w-8 h-8 rounded-full bg-[#00A884] hover:bg-[#008f6f] disabled:opacity-40 flex items-center justify-center shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Expandable WhatsApp "More" Call Controls Tray */}
      {showMoreTray && (
        <div className="relative z-30 mx-auto mb-2 w-[92%] max-w-md rounded-2xl bg-[#202C33]/95 backdrop-blur-md border border-white/10 p-4 shadow-2xl space-y-3.5">
          {/* Quick Live Reactions */}
          <div className="flex items-center justify-between gap-1 pb-2.5 border-b border-white/10">
            {CALL_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSendReaction(emoji)}
                className="w-10 h-10 rounded-full hover:bg-white/10 text-xl flex items-center justify-center transition-transform active:scale-90"
              >
                {emoji}
              </button>
            ))}
          </div>

          {/* Feature Actions */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <button
              type="button"
              onClick={() => {
                onToggleHold();
                setShowMoreTray(false);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/10 transition-colors"
            >
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  onHold ? 'bg-amber-500 text-black' : 'bg-white/10 text-white'
                }`}
              >
                {onHold ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </span>
              <span className="text-[11px] text-[#E9EDEF]">{onHold ? 'Resume' : 'Hold'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowInCallChat((v) => !v);
                setShowMoreTray(false);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/10 transition-colors"
            >
              <span className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </span>
              <span className="text-[11px] text-[#E9EDEF]">Chat</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleRecording();
                setShowMoreTray(false);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/10 transition-colors"
            >
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  isRecording ? 'bg-red-600 text-white' : 'bg-white/10 text-white'
                }`}
              >
                {isRecording ? <Square className="w-4 h-4" /> : <Disc className="w-4 h-4" />}
              </span>
              <span className="text-[11px] text-[#E9EDEF]">
                {isRecording ? 'Stop Rec' : 'Record'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSwitchCamera();
                setShowMoreTray(false);
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/10 transition-colors"
            >
              <span className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center">
                <SwitchCamera className="w-4 h-4" />
              </span>
              <span className="text-[11px] text-[#E9EDEF]">Flip Cam</span>
            </button>
          </div>

          {/* Audio Output Device Selector (Speaker / Headphones / Bluetooth) */}
          {audioDevices.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <p className="text-[11px] text-[#8696A0] flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5" />
                <span>Audio Output Device</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {audioDevices.map((dev, idx) => {
                  const isActive =
                    selectedSinkId === dev.deviceId ||
                    (!selectedSinkId && dev.deviceId === 'default');
                  return (
                    <button
                      key={dev.deviceId || idx}
                      type="button"
                      onClick={() => onSelectSinkId(dev.deviceId)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium truncate max-w-full transition-colors ${
                        isActive
                          ? 'bg-[#00A884] text-white'
                          : 'bg-white/10 text-[#AEBAC1] hover:bg-white/20'
                      }`}
                    >
                      {dev.label || `Audio Output ${idx + 1}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* WhatsApp-Style Bottom Controls Dock */}
      <div className="relative z-20 pb-5 sm:pb-6 safe-pb pt-3 px-2.5 sm:px-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-center">
        <div className="flex items-center gap-1.5 min-[380px]:gap-2.5 sm:gap-4 px-3 sm:px-6 py-2.5 sm:py-3 rounded-full bg-[#202C33]/92 backdrop-blur-md border border-white/10 shadow-2xl max-w-full">
          {/* 1. More Features */}
          <button
            type="button"
            onClick={() => setShowMoreTray((v) => !v)}
            aria-label="More call features"
            title="Hold, Chat, Record, Reactions"
            className={`w-10 h-10 min-[380px]:w-11 min-[380px]:h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              showMoreTray || onHold || isRecording
                ? 'bg-[#00A884] text-white'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {/* 2. Speaker / Normal Toggle */}
          <button
            type="button"
            onClick={onToggleSpeaker}
            aria-label={speakerMode === 'speaker' ? 'Switch to normal mode' : 'Switch to speaker mode'}
            title={speakerMode === 'speaker' ? 'Speaker ON (tap for Normal)' : 'Normal mode (tap for Speaker)'}
            className={`w-10 h-10 min-[380px]:w-11 min-[380px]:h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              speakerMode === 'speaker'
                ? 'bg-white text-[#111B21]'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            {speakerMode === 'speaker' ? (
              <Volume2 className="w-5 h-5" />
            ) : (
              <Volume1 className="w-5 h-5" />
            )}
          </button>

          {/* 3. Video Camera Toggle */}
          <button
            type="button"
            onClick={onToggleVideo}
            aria-label={videoOff ? 'Turn camera on' : 'Turn camera off'}
            title={videoOff ? 'Turn camera on' : 'Turn camera off'}
            className={`w-10 h-10 min-[380px]:w-11 min-[380px]:h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              videoOff && !screenSharing
                ? 'bg-white/10 hover:bg-white/20 text-white'
                : 'bg-white text-[#111B21]'
            }`}
          >
            {videoOff && !screenSharing ? (
              <VideoOff className="w-5 h-5" />
            ) : (
              <Video className="w-5 h-5" />
            )}
          </button>

          {/* 4. Screen Share Toggle */}
          <button
            type="button"
            onClick={onToggleScreenShare}
            aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
            title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
            className={`w-10 h-10 min-[380px]:w-11 min-[380px]:h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              screenSharing
                ? 'bg-[#00A884] text-white ring-2 ring-[#25D366]/60'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            {screenSharing ? (
              <MonitorOff className="w-5 h-5" />
            ) : (
              <MonitorUp className="w-5 h-5" />
            )}
          </button>

          {/* 5. Microphone Mute Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={audioMuted ? 'Unmute' : 'Mute'}
            className={`w-10 h-10 min-[380px]:w-11 min-[380px]:h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              audioMuted
                ? 'bg-white text-[#111B21]'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            {audioMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* 6. End Call */}
          <button
            type="button"
            onClick={onEnd}
            aria-label="End call"
            title="End call"
            className="w-12 h-10 min-[380px]:w-13 min-[380px]:h-11 sm:w-15 sm:h-12 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-transform active:scale-95 shrink-0"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
