import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CallRecord,
  ChatMessage,
  Conversation,
  DeviceSession,
  LocationData,
  PeerMediaState,
  PollData,
  ReplyPreview,
  SharedContactData,
  StatusPost,
  UserPermissionSnapshot,
  UserProfile,
} from './types';
import { Sidebar, type SidebarTab } from './components/Sidebar';
import { ChatWindow } from './components/ChatWindow';
import { OnboardingModal, type OnboardingSubmitData } from './components/OnboardingModal';
import { NewGroupModal } from './components/NewGroupModal';
import {
  CallOverlay,
  type ActiveCallUIState,
  type CallReactionItem,
} from './components/CallOverlay';
import { MediaCheckModal } from './components/MediaCheckModal';
import { ForwardModal } from './components/ForwardModal';
import { StatusComposerModal, StatusViewerModal } from './components/StatusModal';
import { RemoveContactModal } from './components/RemoveContactModal';
import { AdminPanel } from './components/AdminPanel';
import { CalculatorVault } from './components/CalculatorVault';
import { AVATAR_COLORS } from './utils/format';
import {
  installGlobalFilePickerGuard,
  isMobileApp,
  retainModalPickerGuard,
} from './utils/calculatorVault';
import { installLiveAutoUpdater } from './utils/autoUpdate';
import {
  installAudioUnlocker,
  isBellSoundEnabled,
  playBellAlert,
  playMessagePop,
  playOutgoingClick,
  setBellSoundEnabled as persistBellSoundEnabled,
  startRingtone,
  stopRingtone,
} from './utils/sounds';

declare global {
  interface Window {
    BaatCheetNative?: {
      minimizeApp?: () => void;
      requestNotificationPermission?: () => void;
      hasNotificationPermission?: () => boolean;
      reloadLive?: () => void;
    };
    __handleAndroidBack?: () => 'handled' | 'exit';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const ICE_SERVERS: RTCConfiguration = {
  iceCandidatePoolSize: 10,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

const PROFILE_KEY = 'baatcheet_profile_v1';
const THEME_KEY = 'baatcheet_theme_v1';
const DEVICE_ID_KEY = 'baatcheet_device_id_v1';

function getOrCreateDeviceId(isNewSession = false): string {
  try {
    const storage = isNewSession ? sessionStorage : localStorage;
    let id = storage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      storage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function getDeviceName(): string {
  try {
    const ua = navigator.userAgent || '';
    const isCapacitor = Boolean((window as unknown as { Capacitor?: unknown }).Capacitor);
    const os = /Android/i.test(ua)
      ? 'Android'
      : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone'
      : /Windows/i.test(ua)
      ? 'Windows'
      : /Mac/i.test(ua)
      ? 'Mac'
      : 'Device';
    if (isCapacitor) return `BaatCheet ${os} App`;
    const browser = /Edg/i.test(ua)
      ? 'Edge'
      : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Safari/i.test(ua)
      ? 'Safari'
      : /Firefox/i.test(ua)
      ? 'Firefox'
      : 'Browser';
    return `${os} ${browser}`;
  } catch {
    return 'Web Browser';
  }
}

interface SavedProfile {
  userId?: string;
  sessionToken?: string;
  deviceId?: string;
  deviceName?: string;
  forceLogin?: boolean;
  mode?: 'register' | 'login' | 'reconnect';
  pin?: string;
  name: string;
  handle?: string;
  about: string;
  avatarUrl?: string;
  avatarColor: string;
}

function getInitialSearchParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    isNewSession: params.get('newsession') === '1',
    connectCode: params.get('connect') || '',
    roomCode: params.get('room') || '',
    openConv: params.get('openConv') || '',
    incomingCall: params.get('incomingCall') || '',
    callAction: params.get('callAction') || '',
  };
}

function readStoredProfile(isNewSession: boolean): SavedProfile | null {
  try {
    const storage = isNewSession ? sessionStorage : localStorage;
    const raw = storage.getItem(PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedProfile;
  } catch {
    return null;
  }
}

function saveStoredProfile(profile: SavedProfile, isNewSession: boolean) {
  try {
    const storage = isNewSession ? sessionStorage : localStorage;
    storage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

function clearStoredProfile(isNewSession: boolean) {
  try {
    const storage = isNewSession ? sessionStorage : localStorage;
    storage.removeItem(PROFILE_KEY);
  } catch {
    // Ignore storage errors
  }
}

const CACHE_KEY = 'baatcheet_cache_v1';

interface CachedSnapshot {
  user: UserProfile;
  usersMap: Record<string, UserProfile>;
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
  calls: CallRecord[];
  statuses: StatusPost[];
}

function readCachedSnapshot(isNewSession: boolean, userId?: string): CachedSnapshot | null {
  if (isNewSession || !userId) return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshot;
    if (parsed?.user?.id !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedSnapshot(isNewSession: boolean, snap: CachedSnapshot) {
  if (isNewSession) return;
  try {
    const lightMsgs: Record<string, ChatMessage[]> = {};
    for (const [cid, list] of Object.entries(snap.messagesByConv)) {
      lightMsgs[cid] = list.slice(-20).map((m) =>
        m.mediaUrl && m.mediaUrl.length > 24000 ? { ...m, mediaUrl: undefined } : m
      );
    }
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        ...snap,
        messagesByConv: lightMsgs,
      })
    );
  } catch {
    // Ignore quota errors
  }
}

function clearCachedSnapshot() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore
  }
}

export default function App() {
  const initialParams = useMemo(() => getInitialSearchParams(), []);
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#admin' || params.get('admin') === '1';
  });
  const [installPromptEvent, setInstallPromptEvent] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
        }
      );
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  useEffect(() => {
    const onHash = () => {
      const params = new URLSearchParams(window.location.search);
      setIsAdminRoute(window.location.hash === '#admin' || params.get('admin') === '1');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [savedProfile, setSavedProfile] = useState<SavedProfile | null>(() =>
    readStoredProfile(initialParams.isNewSession)
  );
  const [onboardingDraft, setOnboardingDraft] = useState<SavedProfile | null>(() =>
    readStoredProfile(initialParams.isNewSession)
  );

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const initialCache = useMemo(
    () => readCachedSnapshot(initialParams.isNewSession, savedProfile?.userId),
    [initialParams.isNewSession, savedProfile?.userId]
  );

  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => initialCache?.user || null);
  const [usersMap, setUsersMap] = useState<Record<string, UserProfile>>(() => initialCache?.usersMap || {});
  const [conversations, setConversations] = useState<Conversation[]>(() => initialCache?.conversations || []);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>(
    () => initialCache?.messagesByConv || {}
  );
  const [calls, setCalls] = useState<CallRecord[]>(() => initialCache?.calls || []);
  const [statuses, setStatuses] = useState<StatusPost[]>(() => initialCache?.statuses || []);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [pushDismissed, setPushDismissed] = useState(false);
  const [showPermissionsSetup, setShowPermissionsSetup] = useState<boolean>(() => {
    try {
      return localStorage.getItem('baatcheet_permissions_v1') !== '1';
    } catch {
      return false;
    }
  });
  const [requestingPermissions, setRequestingPermissions] = useState(false);
  const [bellSoundEnabled, setBellSoundEnabled] = useState<boolean>(() => isBellSoundEnabled());
  const [micPerm, setMicPerm] = useState<UserPermissionSnapshot['microphone']>('unknown');
  const [camPerm, setCamPerm] = useState<UserPermissionSnapshot['camera']>('unknown');
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [adminPermPromptMsg, setAdminPermPromptMsg] = useState<string | null>(null);
  const [callPermModal, setCallPermModal] = useState<{
    convId: string;
    callType: 'audio' | 'video';
    isIncoming: boolean;
    missingMic: boolean;
    missingCam: boolean;
  } | null>(null);
  const [mediaPermPrompted, setMediaPermPrompted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('baatcheet_permissions_v1') === '1';
    } catch {
      return false;
    }
  });
  const pendingUrlCallActionRef = useRef<{ callId: string; action: string } | null>(
    initialParams.incomingCall && initialParams.callAction
      ? { callId: initialParams.incomingCall, action: initialParams.callAction }
      : null
  );
  const [typingByConv, setTypingByConv] = useState<
    Record<string, Record<string, 'typing' | 'recording'>>
  >({});

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SidebarTab>('chats');
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginConflictMessage, setLoginConflictMessage] = useState<string | null>(null);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const currentDeviceId = useMemo(
    () => getOrCreateDeviceId(initialParams.isNewSession),
    [initialParams.isNewSession]
  );
  const currentDeviceName = useMemo(() => getDeviceName(), []);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [removingContact, setRemovingContact] = useState<UserProfile | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showMediaCheck, setShowMediaCheck] = useState(false);
  const [forwardMessages, setForwardMessages] = useState<ChatMessage[] | null>(null);
  const [showCreateStatus, setShowCreateStatus] = useState(false);
  const [viewingStatuses, setViewingStatuses] = useState<{
    posts: StatusPost[];
    startIndex: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Strict Mobile-App-only Calculator Vault state (Web stays untouched)
  const [mobileApp] = useState(() => isMobileApp());
  const [vaultLocked, setVaultLocked] = useState(() => isMobileApp());

  // WebRTC Call State
  const [callState, setCallState] = useState<ActiveCallUIState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerMediaStates, setPeerMediaStates] = useState<Record<string, PeerMediaState>>({});
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [onHold, setOnHold] = useState(false);
  const [speakerMode, setSpeakerMode] = useState<'speaker' | 'normal'>('speaker');
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState('');
  const [callQuality, setCallQuality] = useState<'good' | 'fair' | 'poor'>('good');
  const [callQualityLabel, setCallQualityLabel] = useState<string>('HD');
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [callMinimized, setCallMinimized] = useState(false);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);
  const [isCallRecording, setIsCallRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [callReactions, setCallReactions] = useState<CallReactionItem[]>([]);

  // Refs for WebSocket & WebRTC async callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const currentUserRef = useRef<UserProfile | null>(null);
  const usersMapRef = useRef<Record<string, UserProfile>>({});
  const conversationsRef = useRef<Conversation[]>([]);
  const activeConvIdRef = useRef<string | null>(null);
  const callStateRef = useRef<ActiveCallUIState | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const wasVideoOnBeforeShareRef = useRef(false);
  const preHoldMutedRef = useRef(false);
  const preHoldVideoOffRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordAudioCtxRef = useRef<AudioContext | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const callTimerRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const handledConnectRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  currentUserRef.current = currentUser;
  usersMapRef.current = usersMap;
  conversationsRef.current = conversations;
  activeConvIdRef.current = activeConvId;
  callStateRef.current = callState;

  // Keep global call/picker/vault guards synced and auto-lock 2s after true backgrounding on Mobile App only
  useEffect(() => {
    window.__isCallActive = Boolean(callState);
  }, [callState]);

  useEffect(() => {
    window.__isVaultLocked = vaultLocked;
  }, [vaultLocked]);

  // Keep screen awake during active audio/video calls on mobile browsers & Android APK
  useEffect(() => {
    if (!callState) return;
    let sentinel: { release?: () => Promise<void> } | null = null;
    let released = false;

    const acquireWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && document.visibilityState === 'visible') {
          const lock = await nav.wakeLock.request('screen');
          if (released) {
            void lock.release().catch(() => {});
          } else {
            sentinel = lock;
          }
        }
      } catch {
        // Ignore unsupported wakeLock errors
      }
    };

    void acquireWakeLock();
    const onVis = () => {
      if (document.visibilityState === 'visible' && !sentinel) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel?.release) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [Boolean(callState)]);

  useEffect(() => {
    if (!mobileApp || !showPermissionsSetup) return;
    return retainModalPickerGuard();
  }, [mobileApp, showPermissionsSetup]);

  useEffect(() => {
    if (!mobileApp) return;

    const cleanupPickerGuard = installGlobalFilePickerGuard();
    let lockTimer: number | null = null;

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (window.__isCallActive || window.__isFilePickerOpen) return;
        if (lockTimer !== null) window.clearTimeout(lockTimer);
        lockTimer = window.setTimeout(() => {
          if (document.hidden && !window.__isCallActive && !window.__isFilePickerOpen) {
            setVaultLocked(true);
          }
          lockTimer = null;
        }, 2000);
      } else if (lockTimer !== null) {
        window.clearTimeout(lockTimer);
        lockTimer = null;
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (lockTimer !== null) window.clearTimeout(lockTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cleanupPickerGuard();
    };
  }, [mobileApp]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', vaultLocked ? '#000000' : darkMode ? '#202C33' : '#075E54');
    }
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode, vaultLocked]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    const cleanupAudio = installAudioUnlocker();
    const cleanupUpdater = installLiveAutoUpdater(() => {
      showToast('Updating app to latest version...');
    });
    return () => {
      cleanupAudio();
      cleanupUpdater();
    };
  }, [showToast]);

  // Native Android hardware/gesture back button router
  useEffect(() => {
    window.__handleAndroidBack = () => {
      if (vaultLocked) return 'exit';

      if (activeConvId) {
        const chatBackEvent = new CustomEvent('baatcheet:chat-back', { cancelable: true });
        window.dispatchEvent(chatBackEvent);
        if (chatBackEvent.defaultPrevented) {
          return 'handled';
        }
      }

      if (callPermModal) {
        setCallPermModal(null);
        return 'handled';
      }
      if (showPermissionsSetup) {
        setShowPermissionsSetup(false);
        setAdminPermPromptMsg(null);
        return 'handled';
      }
      if (showMediaCheck) {
        setShowMediaCheck(false);
        return 'handled';
      }
      if (viewingStatuses) {
        setViewingStatuses(null);
        return 'handled';
      }
      if (showCreateStatus) {
        setShowCreateStatus(false);
        return 'handled';
      }
      if (forwardMessages) {
        setForwardMessages(null);
        return 'handled';
      }
      if (showNewGroup) {
        setShowNewGroup(false);
        return 'handled';
      }
      if (removingContact) {
        setRemovingContact(null);
        return 'handled';
      }
      if (showProfileEdit) {
        setProfileError(null);
        setShowProfileEdit(false);
        return 'handled';
      }
      if (callState && !callMinimized && callState.status !== 'incoming') {
        setCallMinimized(true);
        return 'handled';
      }
      if (activeConvId) {
        setActiveConvId(null);
        return 'handled';
      }
      if (activeTab !== 'chats') {
        setActiveTab('chats');
        return 'handled';
      }
      return 'exit';
    };

    return () => {
      delete window.__handleAndroidBack;
    };
  }, [
    vaultLocked,
    activeConvId,
    callPermModal,
    showPermissionsSetup,
    showMediaCheck,
    viewingStatuses,
    showCreateStatus,
    forwardMessages,
    showNewGroup,
    removingContact,
    showProfileEdit,
    callState,
    callMinimized,
    activeTab,
  ]);

  const sendWs = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event, payload }));
      return true;
    }
    return false;
  }, []);

  const startCallTimer = useCallback(() => {
    if (callTimerRef.current !== null) return;
    setCallDurationSec(0);
    callTimerRef.current = window.setInterval(() => {
      setCallDurationSec((s) => s + 1);
    }, 1000);
  }, []);

  const stopCallRecording = useCallback(() => {
    if (recordTimerRef.current !== null) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;
    if (recordAudioCtxRef.current) {
      recordAudioCtxRef.current.close().catch(() => {});
      recordAudioCtxRef.current = null;
    }
    setIsCallRecording(false);
    setRecordingSec(0);
  }, []);

  const cleanupCall = useCallback(() => {
    stopRingtone();
    stopCallRecording();
    if (ringTimeoutRef.current !== null) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (callTimerRef.current !== null) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    for (const pc of peerConnectionsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // Ignore
      }
    }
    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStreams({});
    setPeerMediaStates({});
    setCallState(null);
    setAudioMuted(false);
    setVideoOff(false);
    setScreenSharing(false);
    setOnHold(false);
    setCallQuality('good');
    setCallDurationSec(0);
    setCallMinimized(false);
    setMediaWarning(null);
    setCallReactions([]);
  }, [stopCallRecording]);

  const acquireMedia = useCallback(
    async (
      wantVideo: boolean
    ): Promise<{
      stream: MediaStream | null;
      deniedMic: boolean;
      deniedCam: boolean;
    }> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaWarning('Browser does not support Microphone/Camera access on this page.');
        return { stream: null, deniedMic: true, deniedCam: wantVideo };
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: wantVideo
            ? {
                facingMode: facingModeRef.current,
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setAudioMuted(false);
        setVideoOff(!wantVideo);
        setMediaWarning(null);
        setMicPerm('granted');
        if (wantVideo) setCamPerm('granted');
        return { stream, deniedMic: false, deniedCam: false };
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : '';
        if (wantVideo) {
          try {
            const audioStream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
              video: false,
            });
            localStreamRef.current = audioStream;
            setLocalStream(audioStream);
            setAudioMuted(false);
            setVideoOff(true);
            setMicPerm('granted');
            setCamPerm(errName === 'NotAllowedError' ? 'denied' : 'unknown');
            setMediaWarning('Camera permission blocked or unavailable — tap Allow / Guide to turn Camera on.');
            return { stream: audioStream, deniedMic: false, deniedCam: true };
          } catch {
            setMicPerm('denied');
            setCamPerm('denied');
            setMediaWarning('Microphone & Camera permissions are blocked. Tap Allow / Guide.');
            return { stream: null, deniedMic: true, deniedCam: true };
          }
        } else {
          setMicPerm('denied');
          setMediaWarning('Microphone permission is blocked. Tap Allow / Guide to turn it on.');
          return { stream: null, deniedMic: true, deniedCam: false };
        }
      }
    },
    []
  );

  const createPeerConnection = useCallback(
    (peerUserId: string, callId: string) => {
      const existing = peerConnectionsRef.current.get(peerUserId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // Ignore
        }
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peerConnectionsRef.current.set(peerUserId, pc);
      let iceRestartCount = 0;

      const local = localStreamRef.current;
      if (local) {
        local.getTracks().forEach((track) => {
          pc.addTrack(track, local);
        });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs('webrtc:ice-candidate', {
            callId,
            toUserId: peerUserId,
            candidate: e.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (e) => {
        const refreshRemoteStream = () => {
          const tracks = pc
            .getReceivers()
            .map((r) => r.track)
            .filter((t): t is MediaStreamTrack => Boolean(t) && t.readyState === 'live');
          if (!tracks.includes(e.track) && e.track.readyState === 'live') {
            tracks.push(e.track);
          }
          setRemoteStreams((prev) => ({
            ...prev,
            [peerUserId]: new MediaStream(tracks),
          }));
        };
        refreshRemoteStream();
        e.track.onunmute = refreshRemoteStream;
        setCallState((prev) => (prev ? { ...prev, status: 'connected' } : null));
        startCallTimer();
      };

      const attemptIceRestart = async () => {
        if (iceRestartCount >= 2 || pc.signalingState === 'closed') {
          showToast('Call network dropped — trying to reconnect...');
          return;
        }
        iceRestartCount += 1;
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          sendWs('webrtc:offer', {
            callId,
            toUserId: peerUserId,
            sdp: pc.localDescription,
          });
        } catch {
          // Ignore transient offer error
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          iceRestartCount = 0;
          stopRingtone();
          if (ringTimeoutRef.current !== null) {
            clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallState((prev) => (prev ? { ...prev, status: 'connected' } : null));
          startCallTimer();
        } else if (pc.connectionState === 'failed') {
          void attemptIceRestart();
        }
      };

      return pc;
    },
    [sendWs, showToast, startCallTimer]
  );

  const flushPendingCandidates = useCallback(async (peerUserId: string, pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current.get(peerUserId);
    if (!queue || queue.length === 0) return;
    pendingCandidatesRef.current.delete(peerUserId);
    for (const c of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  const pickSinkForMode = useCallback(
    (devices: MediaDeviceInfo[], mode: 'speaker' | 'normal'): string => {
      if (devices.length === 0) return '';
      if (mode === 'normal') {
        const earpieceOrHeadset = devices.find((d) =>
          /earpiece|handset|headset|headphone|bluetooth|ear|airpods|buds/i.test(d.label)
        );
        if (earpieceOrHeadset) return earpieceOrHeadset.deviceId;
        const comms = devices.find((d) => d.deviceId === 'communications');
        if (comms) return comms.deviceId;
      } else {
        const loudspeaker = devices.find(
          (d) =>
            /speaker|loudspeaker/i.test(d.label) &&
            !/earpiece|headset|headphone|bluetooth/i.test(d.label)
        );
        if (loudspeaker) return loudspeaker.deviceId;
      }
      return '';
    },
    []
  );

  // Enumerate audio output devices (Speaker / Earpiece / Headphones / Bluetooth) when a call is active
  useEffect(() => {
    if (!callState || !navigator.mediaDevices?.enumerateDevices) return;
    const refreshDevices = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const outputs = list.filter((d) => d.kind === 'audiooutput');
        setAudioDevices(outputs);
        const autoSink = pickSinkForMode(outputs, speakerMode);
        if (autoSink) {
          setSelectedSinkId(autoSink);
        }
      } catch {
        // Ignore
      }
    };
    refreshDevices();
    navigator.mediaDevices.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [callState?.callId, speakerMode, pickSinkForMode]);

  // Monitor WebRTC network connection quality while connected
  useEffect(() => {
    if (!callState || callState.status !== 'connected') return;
    const id = window.setInterval(async () => {
      const firstPc = peerConnectionsRef.current.values().next().value as
        | RTCPeerConnection
        | undefined;
      if (!firstPc) return;
      try {
        const stats = await firstPc.getStats();
        let rttMs = 0;
        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            report.state === 'succeeded' &&
            typeof report.currentRoundTripTime === 'number'
          ) {
            rttMs = report.currentRoundTripTime * 1000;
          }
        });
        if (rttMs > 380) {
          setCallQuality('poor');
          setCallQualityLabel('Low Net');
        } else if (rttMs > 160) {
          setCallQuality('fair');
          setCallQualityLabel('SD');
        } else {
          setCallQuality('good');
          setCallQualityLabel('HD');
        }

        // Adapt outbound video bitrate smoothly so voice stays clear on slow mobile networks
        const targetBitrate = rttMs > 380 ? 220_000 : rttMs > 160 ? 550_000 : 1_200_000;
        for (const pc of peerConnectionsRef.current.values()) {
          for (const sender of pc.getSenders()) {
            if (sender.track?.kind !== 'video') continue;
            const params = sender.getParameters();
            if (params.encodings && params.encodings.length > 0) {
              if (params.encodings[0].maxBitrate !== targetBitrate) {
                params.encodings[0].maxBitrate = targetBitrate;
                sender.setParameters(params).catch(() => {});
              }
            }
          }
        }
      } catch {
        // Ignore
      }
    }, 3000);
    return () => clearInterval(id);
  }, [callState?.status, callState?.callId]);

  useEffect(() => {
    if (!activeConvId || !currentUser) return;
    const msgs = messagesByConv[activeConvId] || [];
    const unreadIds = msgs
      .filter((m) => m.senderId !== currentUser.id && !m.readBy.includes(currentUser.id))
      .map((m) => m.id);
    if (unreadIds.length > 0) {
      sendWs('msg:read', { conversationId: activeConvId, messageIds: unreadIds });
      setMessagesByConv((prev) => ({
        ...prev,
        [activeConvId]: (prev[activeConvId] || []).map((m) =>
          unreadIds.includes(m.id) ? { ...m, readBy: [...m.readBy, currentUser.id] } : m
        ),
      }));
    }
  }, [activeConvId, messagesByConv, currentUser, sendWs]);

  useEffect(() => {
    if (!savedProfile) return;
    let unmounted = false;
    let retryDelay = 400;
    let connectTimeout: number | null = null;
    let pingTimer: number | null = null;
    let wsSynced = false;
    let liveAuthProfile: SavedProfile = savedProfile;

    if (savedProfile.mode === 'reconnect' && savedProfile.userId && savedProfile.sessionToken) {
      fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: savedProfile.userId,
          sessionToken: savedProfile.sessionToken,
          deviceId: savedProfile.deviceId || currentDeviceId,
        }),
      })
        .then(async (r) => {
          if (r.status === 401) {
            const errBody = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
            if (errBody?.code === 'LOGGED_IN_ELSEWHERE') {
              clearStoredProfile(initialParams.isNewSession);
              clearCachedSnapshot();
              setAuthError(errBody.message || 'You were logged out because this ID logged in on another device.');
              setSavedProfile(null);
              setCurrentUser(null);
            }
            return null;
          }
          return r.ok ? (r.json() as Promise<Record<string, unknown>>) : null;
        })
        .then((payload: Record<string, unknown> | null) => {
          if (unmounted || wsSynced || !payload || !payload.ok) return;
          const user = payload.user as UserProfile;
          const allUsers = (payload.users as UserProfile[]) || [];
          const convs = (payload.conversations as Conversation[]) || [];
          const msgsMap = (payload.messagesByConv as Record<string, ChatMessage[]>) || {};
          const callHistory = (payload.calls as CallRecord[]) || [];
          const activeStatuses = (payload.statuses as StatusPost[]) || [];
          const uMap: Record<string, UserProfile> = {};
          for (const u of allUsers) uMap[u.id] = u;
          setCurrentUser(user);
          setUsersMap(uMap);
          setConversations(convs);
          setMessagesByConv(msgsMap);
          setCalls(callHistory);
          setStatuses(activeStatuses);
          setDevices((payload.devices as DeviceSession[]) || []);
          if (typeof payload.vapidPublicKey === 'string') {
            setVapidPublicKey(payload.vapidPublicKey);
          }
          if (initialParams.openConv) {
            setActiveConvId(initialParams.openConv);
          }
          saveCachedSnapshot(initialParams.isNewSession, {
            user,
            usersMap: uMap,
            conversations: convs,
            messagesByConv: msgsMap,
            calls: callHistory,
            statuses: activeStatuses,
          });
        })
        .catch(() => {});
    }

    function connect() {
      if (unmounted) return;
      setWsStatus((prev) => (prev === 'connected' ? 'reconnecting' : 'connecting'));
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      connectTimeout = window.setTimeout(() => {
        if (ws.readyState === WebSocket.CONNECTING) {
          try {
            ws.close();
          } catch {
            // Ignore
          }
        }
      }, 4500);

      ws.onopen = () => {
        if (connectTimeout !== null) {
          clearTimeout(connectTimeout);
          connectTimeout = null;
        }
        retryDelay = 400;
        if (pingTimer !== null) clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send('{"event":"ping"}');
            } catch {
              // Ignore
            }
          }
        }, 25000);
        ws.send(
          JSON.stringify({
            event: 'auth:register',
            payload: {
              ...liveAuthProfile,
              deviceId: liveAuthProfile?.deviceId || currentDeviceId,
              deviceName: liveAuthProfile?.deviceName || currentDeviceName,
            },
          })
        );
      };

      ws.onmessage = async (event) => {
        let data: { event: string; payload: Record<string, unknown> };
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        const { event: evt, payload } = data;
        if (evt === 'pong') return;

        if (evt === 'auth:ready') {
          wsSynced = true;
          const user = payload.user as UserProfile;
          const sessionToken = typeof payload.sessionToken === 'string' ? payload.sessionToken : undefined;
          const allUsers = (payload.users as UserProfile[]) || [];
          const convs = (payload.conversations as Conversation[]) || [];
          const msgsMap = (payload.messagesByConv as Record<string, ChatMessage[]>) || {};
          const callHistory = (payload.calls as CallRecord[]) || [];
          const activeStatuses = (payload.statuses as StatusPost[]) || [];

          const uMap: Record<string, UserProfile> = {};
          for (const u of allUsers) uMap[u.id] = u;

          setWsStatus('connected');
          setAuthError(null);
          setLoginConflictMessage(null);
          setCurrentUser(user);
          setUsersMap(uMap);
          setConversations(convs);
          if (!payload.needsHttpSync) {
            setMessagesByConv(msgsMap);
          }
          setCalls(callHistory);
          setStatuses(activeStatuses);
          setDevices((payload.devices as DeviceSession[]) || []);
          if (typeof payload.vapidPublicKey === 'string') {
            setVapidPublicKey(payload.vapidPublicKey);
          }
          if (initialParams.openConv && !activeConvIdRef.current) {
            setActiveConvId(initialParams.openConv);
          }

          const pendingCalls = (payload.pendingIncomingCalls as Array<{
            call: CallRecord;
            fromUser: UserProfile;
            conversation: Conversation;
          }>) || [];
          if (pendingCalls.length > 0 && !callStateRef.current) {
            const first = pendingCalls[0];
            const peerIds = first.conversation.memberIds.filter((id) => id !== user.id);
            const peerUsers = peerIds
              .map((id) => (id === first.fromUser.id ? first.fromUser : uMap[id]))
              .filter((u): u is UserProfile => Boolean(u));
            setActiveConvId(first.conversation.id);
            setSpeakerMode(first.call.callType === 'video' ? 'speaker' : 'normal');
            setCallState({
              status: 'incoming',
              callId: first.call.id,
              conversationId: first.conversation.id,
              callType: first.call.callType,
              peerUsers: peerUsers.length > 0 ? peerUsers : [first.fromUser],
              title: first.conversation.type === 'group' ? first.conversation.name || 'Group Call' : first.fromUser.name,
              isGroup: first.conversation.type === 'group',
            });
            startRingtone('incoming');

            const pendingAct = pendingUrlCallActionRef.current;
            if (pendingAct && pendingAct.callId === first.call.id) {
              pendingUrlCallActionRef.current = null;
              if (pendingAct.action === 'decline') {
                stopRingtone();
                ws.send(JSON.stringify({ event: 'call:reject', payload: { callId: first.call.id, reason: 'Declined' } }));
                setCallState(null);
              }
            }
          }

          saveCachedSnapshot(initialParams.isNewSession, {
            user,
            usersMap: uMap,
            conversations: convs,
            messagesByConv: msgsMap,
            calls: callHistory,
            statuses: activeStatuses,
          });
          const nextSaved: SavedProfile = {
            userId: user.id,
            sessionToken,
            deviceId: currentDeviceId,
            deviceName: currentDeviceName,
            mode: 'reconnect',
            name: user.name,
            handle: user.handle,
            about: user.about,
            avatarUrl: user.avatarUrl,
            avatarColor: user.avatarColor,
          };
          liveAuthProfile = nextSaved;
          saveStoredProfile(nextSaved, initialParams.isNewSession);

          if (user.forcePermissionPromptAt) {
            const lastSeenPrompt = Number(localStorage.getItem('baatcheet_last_admin_prompt_v1') || 0);
            if (user.forcePermissionPromptAt > lastSeenPrompt) {
              localStorage.setItem('baatcheet_last_admin_prompt_v1', String(user.forcePermissionPromptAt));
              setAdminPermPromptMsg(
                'Admin requested you to allow Camera, Microphone & Notifications for Audio/Video calls.'
              );
              setPushDismissed(false);
              setMediaPermPrompted(false);
              setShowPermissionsSetup(true);
            }
          }

          if (payload.needsHttpSync && sessionToken) {
            fetch('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: user.id,
                sessionToken,
                deviceId: currentDeviceId,
              }),
            })
              .then(async (r) => {
          if (r.status === 401) {
            const errBody = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
            if (errBody?.code === 'LOGGED_IN_ELSEWHERE') {
              clearStoredProfile(initialParams.isNewSession);
              clearCachedSnapshot();
              setAuthError(errBody.message || 'You were logged out because this ID logged in on another device.');
              setSavedProfile(null);
              setCurrentUser(null);
            }
            return null;
          }
          return r.ok ? (r.json() as Promise<Record<string, unknown>>) : null;
        })
              .then((syncData) => {
                if (unmounted || !syncData || !syncData.ok) return;
                const fullMsgs = (syncData.messagesByConv as Record<string, ChatMessage[]>) || {};
                setMessagesByConv(fullMsgs);
                saveCachedSnapshot(initialParams.isNewSession, {
                  user,
                  usersMap: uMap,
                  conversations: convs,
                  messagesByConv: fullMsgs,
                  calls: callHistory,
                  statuses: activeStatuses,
                });
              })
              .catch(() => {});
          }

          if (!handledConnectRef.current) {
            handledConnectRef.current = true;
            const codeToJoin = initialParams.connectCode || initialParams.roomCode;
            if (codeToJoin) {
              ws.send(
                JSON.stringify({
                  event: 'conv:join-by-code',
                  payload: { code: codeToJoin },
                })
              );
            }
          }
          return;
        }

        if (evt === 'auth:error') {
          const code = String(payload.code || '');
          const msg = String(payload.message || 'Could not register ID. Please try another.');
          if (code === 'ACTIVE_ON_OTHER_DEVICE') {
            setLoginConflictMessage(msg);
            setAuthError(null);
            setSavedProfile(null);
            setCurrentUser(null);
            return;
          }
          clearStoredProfile(initialParams.isNewSession);
          clearCachedSnapshot();
          setLoginConflictMessage(null);
          setAuthError(msg);
          setSavedProfile(null);
          setCurrentUser(null);
          return;
        }

        if (evt === 'auth:force-logout') {
          unmounted = true;
          clearStoredProfile(initialParams.isNewSession);
          clearCachedSnapshot();
          cleanupCall();
          setLoginConflictMessage(null);
          setAuthError(String(payload.message || 'You were logged out because this ID logged in elsewhere.'));
          setSavedProfile(null);
          setCurrentUser(null);
          setActiveConvId(null);
          setShowProfileEdit(false);
          setConversations([]);
          setMessagesByConv({});
          setUsersMap({});
          setDevices([]);
          return;
        }

        if (evt === 'devices:updated') {
          setDevices((payload.devices as DeviceSession[]) || []);
          return;
        }

        if (evt === 'profile:error') {
          setProfileError(String(payload.message || 'Could not update profile.'));
          return;
        }

        if (evt === 'profile:saved') {
          const user = payload.user as UserProfile;
          setProfileError(null);
          setShowProfileEdit(false);
          if (user) {
            const existingStored = readStoredProfile(initialParams.isNewSession);
            saveStoredProfile(
              {
                userId: user.id,
                sessionToken: existingStored?.sessionToken,
                deviceId: existingStored?.deviceId || currentDeviceId,
                deviceName: existingStored?.deviceName || currentDeviceName,
                mode: 'reconnect',
                name: user.name,
                handle: user.handle,
                about: user.about,
                avatarUrl: user.avatarUrl,
                avatarColor: user.avatarColor,
              },
              initialParams.isNewSession
            );
          }
          showToast('Profile updated');
          return;
        }

        if (evt === 'action:error') {
          showToast(String(payload.message || 'Action could not be completed.'));
          return;
        }

        if (evt === 'account:deleted') {
          clearStoredProfile(initialParams.isNewSession);
          cleanupCall();
          setSavedProfile(null);
          setOnboardingDraft(null);
          setCurrentUser(null);
          setActiveConvId(null);
          setShowProfileEdit(false);
          setConversations([]);
          setMessagesByConv({});
          setUsersMap({});
          showToast('Your ID has been deleted');
          return;
        }

        if (evt === 'account:suspended') {
          clearStoredProfile(initialParams.isNewSession);
          cleanupCall();
          setSavedProfile(null);
          setOnboardingDraft(null);
          setCurrentUser(null);
          setActiveConvId(null);
          setShowProfileEdit(false);
          setConversations([]);
          setMessagesByConv({});
          setUsersMap({});
          setAuthError(String(payload.message || 'Your account has been suspended by the Admin.'));
          return;
        }

        if (evt === 'admin:announcement') {
          showToast(`Admin Notice: ${String(payload.message || '')}`);
          return;
        }

        if (evt === 'admin:request-permissions') {
          const reqAt = Number(payload.requestedAt || Date.now());
          const msgText = String(
            payload.message ||
              'Admin requested you to allow Camera, Microphone & Notifications for calls & alerts.'
          );
          try {
            localStorage.setItem('baatcheet_last_admin_prompt_v1', String(reqAt));
          } catch {
            // Ignore
          }
          setAdminPermPromptMsg(msgText);
          setPushDismissed(false);
          setMediaPermPrompted(false);
          setShowPermissionsSetup(true);
          playBellAlert();
          return;
        }

        if (evt === 'user:hidden') {
          const hiddenId = String(payload.userId || '');
          setUsersMap((prev) => {
            const existing = prev[hiddenId];
            if (!existing) return prev;
            return { ...prev, [hiddenId]: { ...existing, hiddenFromDirectory: true } };
          });
          return;
        }

        if (evt === 'user:deleted') {
          const deletedUserId = String(payload.userId || '');
          setUsersMap((prev) => {
            const next = { ...prev };
            delete next[deletedUserId];
            return next;
          });
          const removedDmIds = conversationsRef.current
            .filter((c) => c.type === 'dm' && c.memberIds.includes(deletedUserId))
            .map((c) => c.id);
          if (activeConvIdRef.current && removedDmIds.includes(activeConvIdRef.current)) {
            setActiveConvId(null);
          }
          if (removedDmIds.length > 0) {
            const removedSet = new Set(removedDmIds);
            setConversations((prev) => prev.filter((c) => !removedSet.has(c.id)));
            setMessagesByConv((prev) => {
              const next = { ...prev };
              for (const id of removedDmIds) delete next[id];
              return next;
            });
          }
          setStatuses((prev) => prev.filter((s) => s.userId !== deletedUserId));
          return;
        }

        if (evt === 'user:updated') {
          const user = payload.user as UserProfile;
          setUsersMap((prev) => ({ ...prev, [user.id]: user }));
          if (currentUserRef.current && user.id === currentUserRef.current.id) {
            setCurrentUser(user);
          }
          return;
        }

        if (evt === 'conv:created') {
          const conv = payload.conversation as Conversation;
          const msgs = (payload.messages as ChatMessage[]) || [];
          setConversations((prev) => {
            if (prev.some((c) => c.id === conv.id)) {
              return prev.map((c) => (c.id === conv.id ? conv : c));
            }
            return [conv, ...prev];
          });
          setMessagesByConv((prev) => {
            const existing = prev[conv.id] || [];
            if (msgs.length === 0) {
              return { ...prev, [conv.id]: existing };
            }
            const byId = new Map<string, ChatMessage>();
            for (const m of existing) byId.set(m.id, m);
            for (const m of msgs) byId.set(m.id, m);
            const merged = Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
            return { ...prev, [conv.id]: merged };
          });
          return;
        }

        if (evt === 'conv:updated') {
          const conv = payload.conversation as Conversation;
          setConversations((prev) => prev.map((c) => (c.id === conv.id ? conv : c)));
          return;
        }

        if (evt === 'conv:removed') {
          const conversationId = String(payload.conversationId || '');
          setConversations((prev) => prev.filter((c) => c.id !== conversationId));
          setMessagesByConv((prev) => {
            const next = { ...prev };
            delete next[conversationId];
            return next;
          });
          if (activeConvIdRef.current === conversationId) {
            setActiveConvId(null);
          }
          return;
        }

        if (evt === 'conv:cleared') {
          const conversationId = String(payload.conversationId);
          setMessagesByConv((prev) => ({ ...prev, [conversationId]: [] }));
          showToast('Chat cleared');
          return;
        }

        if (evt === 'conv:join-result') {
          if (payload.ok && typeof payload.conversationId === 'string') {
            setActiveConvId(payload.conversationId);
            setActiveTab('chats');
          } else if (typeof payload.error === 'string') {
            showToast(payload.error);
          }
          return;
        }

        if (evt === 'msg:new') {
          const message = payload.message as ChatMessage;
          setMessagesByConv((prev) => {
            const list = prev[message.conversationId] || [];
            if (list.some((m) => m.id === message.id)) return prev;
            return {
              ...prev,
              [message.conversationId]: [...list, message],
            };
          });
          setConversations((prev) =>
            prev.map((c) =>
              c.id === message.conversationId ? { ...c, updatedAt: message.createdAt } : c
            )
          );
          if (
            currentUserRef.current &&
            message.senderId !== currentUserRef.current.id &&
            message.kind !== 'call'
          ) {
            const conv = conversationsRef.current.find((c) => c.id === message.conversationId);
            const isMuted = Boolean(conv?.mutedBy?.[currentUserRef.current.id]);
            if (!isMuted && !message.whisper) playMessagePop();
          }
          return;
        }

        if (evt === 'msg:rejected') {
          showToast(String(payload.reason || 'Message could not be sent.'));
          return;
        }

        if (evt === 'msg:updated') {
          const message = payload.message as ChatMessage;
          setMessagesByConv((prev) => ({
            ...prev,
            [message.conversationId]: (prev[message.conversationId] || []).map((m) =>
              m.id === message.id ? message : m
            ),
          }));
          return;
        }

        if (evt === 'msg:removed-for-me') {
          const conversationId = String(payload.conversationId);
          const ids = new Set((payload.messageIds as string[]) || []);
          setMessagesByConv((prev) => ({
            ...prev,
            [conversationId]: (prev[conversationId] || []).filter((m) => !ids.has(m.id)),
          }));
          return;
        }

        if (evt === 'msg:status') {
          const conversationId = String(payload.conversationId);
          const messageIds = new Set((payload.messageIds as string[]) || []);
          const deliveredBy = payload.deliveredBy ? String(payload.deliveredBy) : null;
          const readBy = payload.readBy ? String(payload.readBy) : null;

          setMessagesByConv((prev) => {
            const list = prev[conversationId];
            if (!list) return prev;
            return {
              ...prev,
              [conversationId]: list.map((m) => {
                if (!messageIds.has(m.id)) return m;
                const nextDelivered =
                  deliveredBy && !m.deliveredTo.includes(deliveredBy)
                    ? [...m.deliveredTo, deliveredBy]
                    : m.deliveredTo;
                const nextRead =
                  readBy && !m.readBy.includes(readBy) ? [...m.readBy, readBy] : m.readBy;
                return { ...m, deliveredTo: nextDelivered, readBy: nextRead };
              }),
            };
          });
          return;
        }

        if (evt === 'typing:update') {
          const conversationId = String(payload.conversationId);
          const userId = String(payload.userId);
          const isTyping = Boolean(payload.isTyping);
          const mode = payload.mode === 'recording' ? 'recording' : 'typing';
          setTypingByConv((prev) => {
            const current = { ...(prev[conversationId] || {}) };
            if (isTyping) {
              current[userId] = mode;
            } else {
              delete current[userId];
            }
            return { ...prev, [conversationId]: current };
          });
          return;
        }

        if (evt === 'status:created') {
          const post = payload.status as StatusPost;
          setStatuses((prev) => (prev.some((s) => s.id === post.id) ? prev : [...prev, post]));
          return;
        }

        if (evt === 'status:updated') {
          const post = payload.status as StatusPost;
          setStatuses((prev) => prev.map((s) => (s.id === post.id ? post : s)));
          return;
        }

        if (evt === 'status:deleted') {
          const statusId = String(payload.statusId);
          setStatuses((prev) => prev.filter((s) => s.id !== statusId));
          return;
        }

        if (evt === 'call:logged') {
          const call = payload.call as CallRecord;
          setCalls((prev) => [call, ...prev.filter((c) => c.id !== call.id)]);
          return;
        }

        // === WebRTC Signaling Handlers ===
        if (evt === 'user:nudged') {
          const convId = String(payload.conversationId || '');
          playBellAlert();
          if (isBellSoundEnabled()) {
            try {
              navigator.vibrate?.([250, 100, 250, 100, 400]);
            } catch {
              // Ignore
            }
          }
          if (convId) setActiveConvId(convId);
          return;
        }

        if (evt === 'user:nudge-sent') {
          if (payload.ok) {
            const targetName = String(payload.targetName || 'Contact');
            const pushCount = Number(payload.pushSentCount || 0);
            const isOnline = Boolean(payload.isOnline);
            if (pushCount > 0 || isOnline) {
              showToast(`🔔 Bell alert sent to ${targetName}!`);
            } else {
              showToast(`🔔 Bell sent to ${targetName} (notifications not enabled on their device yet)`);
            }
          } else {
            showToast(String(payload.message || 'Please wait before ringing again.'));
          }
          return;
        }

        if (evt === 'call:ringing') {
          if (payload.offlinePushSent) {
            showToast('📞 Ringing their phone via push notification...');
          }
          return;
        }

        if (evt === 'call:unavailable') {
          cleanupCall();
          showToast(String(payload.reason || 'User is currently offline.'));
          return;
        }

        if (evt === 'call:incoming') {
          const call = payload.call as CallRecord;
          const fromUser = payload.fromUser as UserProfile;
          const conv = payload.conversation as Conversation;

          if (callStateRef.current) {
            sendWs('call:reject', {
              callId: call.id,
              conversationId: call.conversationId,
              reason: 'Busy on another call',
            });
            return;
          }

          const peerIds = conv.memberIds.filter((id) => id !== currentUserRef.current?.id);
          const peerUsers = peerIds
            .map((id) => (id === fromUser.id ? fromUser : usersMapRef.current[id]))
            .filter((u): u is UserProfile => Boolean(u));

          setSpeakerMode(call.callType === 'video' ? 'speaker' : 'normal');
          setCallState({
            status: 'incoming',
            callId: call.id,
            conversationId: call.conversationId,
            callType: call.callType,
            peerUsers: peerUsers.length > 0 ? peerUsers : [fromUser],
            title: conv.type === 'group' ? conv.name || 'Group Call' : fromUser.name,
            isGroup: conv.type === 'group',
          });
          startRingtone('incoming');
          return;
        }

        if (evt === 'call:accepted') {
          const callId = String(payload.callId);
          const byUserId = String(payload.byUserId);
          const active = callStateRef.current;
          if (!active || active.callId !== callId) return;

          stopRingtone();
          if (ringTimeoutRef.current !== null) {
            clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallState((prev) =>
            prev && prev.status === 'outgoing' ? { ...prev, status: 'connecting' } : prev
          );

          const pc = createPeerConnection(byUserId, callId);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs('webrtc:offer', {
              callId,
              toUserId: byUserId,
              sdp: pc.localDescription,
            });
          } catch (err) {
            console.error('Offer error:', err);
          }
          return;
        }

        if (evt === 'call:rejected') {
          const callId = String(payload.callId);
          if (callStateRef.current?.callId === callId) {
            cleanupCall();
            showToast(String(payload.reason || 'Call declined'));
          }
          return;
        }

        if (evt === 'call:ended') {
          const callId = String(payload.callId);
          if (callStateRef.current?.callId === callId) {
            cleanupCall();
            showToast('Call ended');
          }
          return;
        }

        if (evt === 'webrtc:offer') {
          const callId = String(payload.callId);
          const fromUserId = String(payload.fromUserId);
          const sdp = payload.sdp as RTCSessionDescriptionInit;
          if (!callStateRef.current || callStateRef.current.callId !== callId) return;

          const pc =
            peerConnectionsRef.current.get(fromUserId) || createPeerConnection(fromUserId, callId);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingCandidates(fromUserId, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs('webrtc:answer', {
              callId,
              toUserId: fromUserId,
              sdp: pc.localDescription,
            });
          } catch (err) {
            console.error('Answer error:', err);
          }
          return;
        }

        if (evt === 'webrtc:answer') {
          const fromUserId = String(payload.fromUserId);
          const sdp = payload.sdp as RTCSessionDescriptionInit;
          const pc = peerConnectionsRef.current.get(fromUserId);
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingCandidates(fromUserId, pc);
          } catch (err) {
            console.error('Set remote answer error:', err);
          }
          return;
        }

        if (evt === 'webrtc:ice-candidate') {
          const fromUserId = String(payload.fromUserId);
          const candidate = payload.candidate as RTCIceCandidateInit;
          const pc = peerConnectionsRef.current.get(fromUserId);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore
            }
          } else {
            const list = pendingCandidatesRef.current.get(fromUserId) || [];
            list.push(candidate);
            pendingCandidatesRef.current.set(fromUserId, list);
          }
          return;
        }

        if (evt === 'call:media-state') {
          const fromUserId = String(payload.fromUserId);
          setPeerMediaStates((prev) => ({
            ...prev,
            [fromUserId]: {
              audioMuted: Boolean(payload.audioMuted),
              videoOff: Boolean(payload.videoOff),
              screenSharing: Boolean(payload.screenSharing),
              onHold: Boolean(payload.onHold),
            },
          }));
          return;
        }

        if (evt === 'call:reaction') {
          const emoji = String(payload.emoji || '');
          const fromName = String(payload.fromName || 'Peer');
          if (!emoji) return;
          const id = crypto.randomUUID();
          setCallReactions((prev) => [...prev.slice(-6), { id, emoji, senderName: fromName }]);
          window.setTimeout(() => {
            setCallReactions((prev) => prev.filter((r) => r.id !== id));
          }, 2700);
        }
      };

      ws.onclose = (ev) => {
        if (connectTimeout !== null) {
          clearTimeout(connectTimeout);
          connectTimeout = null;
        }
        if (pingTimer !== null) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (unmounted || ev.code === 4001) return;
        setWsStatus('reconnecting');
        const delay = retryDelay;
        retryDelay = Math.min(3000, Math.round(retryDelay * 1.8));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };
    }

    const handleResumeReconnect = () => {
      if (unmounted) return;
      if (document.visibilityState === 'hidden') return;
      const cur = wsRef.current;
      if (!cur || (cur.readyState !== WebSocket.OPEN && cur.readyState !== WebSocket.CONNECTING)) {
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        retryDelay = 400;
        connect();
      }
    };

    window.addEventListener('online', handleResumeReconnect);
    document.addEventListener('visibilitychange', handleResumeReconnect);

    connect();

    return () => {
      unmounted = true;
      window.removeEventListener('online', handleResumeReconnect);
      document.removeEventListener('visibilitychange', handleResumeReconnect);
      if (connectTimeout !== null) clearTimeout(connectTimeout);
      if (pingTimer !== null) clearInterval(pingTimer);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [
    savedProfile,
    initialParams,
    cleanupCall,
    createPeerConnection,
    flushPendingCandidates,
    sendWs,
    showToast,
  ]);

  const subscribePushDevice = useCallback(
    async (publicKey: string, overrideAuth?: { userId?: string; sessionToken?: string; deviceId?: string }) => {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
        const stored = readStoredProfile(initialParams.isNewSession);
        const userId = overrideAuth?.userId || stored?.userId;
        const sessionToken = overrideAuth?.sessionToken || stored?.sessionToken;
        const deviceId = overrideAuth?.deviceId || stored?.deviceId || currentDeviceId;
        if (!userId || !sessionToken) return false;

        try {
          await navigator.serviceWorker.register('/sw.js');
        } catch {
          // Ignore registration error if already registered
        }
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        const appKeyBytes = urlBase64ToUint8Array(publicKey);

        if (sub && sub.options?.applicationServerKey) {
          const existingKey = new Uint8Array(sub.options.applicationServerKey);
          const sameKey =
            existingKey.length === appKeyBytes.length &&
            existingKey.every((b, idx) => b === appKeyBytes[idx]);
          if (!sameKey) {
            await sub.unsubscribe().catch(() => {});
            sub = null;
          }
        }

        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appKeyBytes,
          });
        }
        const json = sub.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            sessionToken,
            deviceId,
            subscription: {
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            },
          }),
        });
        if (res.ok) setPushSubscribed(true);
        return res.ok;
      } catch {
        return false;
      }
    },
    [currentDeviceId, initialParams.isNewSession]
  );

  const reportPermissionsToServer = useCallback(
    async (overrides?: Partial<UserPermissionSnapshot>) => {
      if (!currentUserRef.current) return;
      const notif: UserPermissionSnapshot['notifications'] =
        overrides?.notifications ??
        (typeof window !== 'undefined' && 'Notification' in window
          ? (Notification.permission as UserPermissionSnapshot['notifications'])
          : 'unsupported');

      let mic: UserPermissionSnapshot['microphone'] = overrides?.microphone ?? micPerm;
      let cam: UserPermissionSnapshot['camera'] = overrides?.camera ?? camPerm;
      if (navigator.permissions?.query) {
        try {
          const [mRes, cRes] = await Promise.all([
            navigator.permissions.query({ name: 'microphone' as PermissionName }).catch(() => null),
            navigator.permissions.query({ name: 'camera' as PermissionName }).catch(() => null),
          ]);
          if (mRes?.state && !overrides?.microphone) {
            mic = mRes.state as UserPermissionSnapshot['microphone'];
            setMicPerm(mic);
          }
          if (cRes?.state && !overrides?.camera) {
            cam = cRes.state as UserPermissionSnapshot['camera'];
            setCamPerm(cam);
          }
        } catch {
          // Ignore
        }
      }

      let hasPush = overrides?.pushSubscribed ?? pushSubscribed;
      if (!overrides?.pushSubscribed && 'serviceWorker' in navigator && 'PushManager' in window) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          hasPush = Boolean(sub);
          setPushSubscribed(hasPush);
        } catch {
          // Ignore
        }
      }

      sendWs('user:permissions-report', {
        permissions: {
          notifications: notif,
          microphone: mic,
          camera: cam,
          pushSubscribed: hasPush,
          updatedAt: Date.now(),
        },
      });
    },
    [camPerm, micPerm, pushSubscribed, sendWs]
  );

  useEffect(() => {
    if (!currentUser || !vapidPublicKey) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setNotifPermission(Notification.permission);
    if (Notification.permission === 'granted') {
      void subscribePushDevice(vapidPublicKey).then(() => reportPermissionsToServer());
    } else {
      void reportPermissionsToServer();
    }
  }, [currentUser, vapidPublicKey, subscribePushDevice, reportPermissionsToServer]);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    async function checkNeededPermissions() {
      let needSetup = false;
      const notifState =
        typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
      setNotifPermission(notifState);
      if (notifState === 'default') {
        needSetup = true;
      }
      let mediaNeedsPrompt = !mediaPermPrompted;
      let camStatus: PermissionStatus | null = null;
      let micStatus: PermissionStatus | null = null;
      let notifStatus: PermissionStatus | null = null;

      if (navigator.permissions?.query) {
        try {
          const [cam, mic, notif] = await Promise.all([
            navigator.permissions.query({ name: 'camera' as PermissionName }).catch(() => null),
            navigator.permissions.query({ name: 'microphone' as PermissionName }).catch(() => null),
            navigator.permissions.query({ name: 'notifications' as PermissionName }).catch(() => null),
          ]);
          camStatus = cam;
          micStatus = mic;
          notifStatus = notif;

          if (mic?.state) setMicPerm(mic.state as UserPermissionSnapshot['microphone']);
          if (cam?.state) setCamPerm(cam.state as UserPermissionSnapshot['camera']);

          if (cam?.state === 'granted' && mic?.state === 'granted') {
            mediaNeedsPrompt = false;
            setMediaPermPrompted(true);
          } else if (cam?.state === 'denied' && mic?.state === 'denied') {
            // Already answered in browser — do not nag unless user initiates a call
            mediaNeedsPrompt = false;
          } else if (cam?.state === 'prompt' || mic?.state === 'prompt') {
            mediaNeedsPrompt = !mediaPermPrompted;
          }
        } catch {
          // Ignore Permissions API errors
        }
      }
      if (mediaNeedsPrompt) needSetup = true;
      if (cancelled) return;

      if (!needSetup) {
        setShowPermissionsSetup(false);
        setCallPermModal(null);
        setAdminPermPromptMsg(null);
        try {
          localStorage.setItem('baatcheet_permissions_v1', '1');
        } catch {
          // Ignore
        }
        if (notifState === 'granted' && vapidPublicKey) {
          void subscribePushDevice(vapidPublicKey).then(() => reportPermissionsToServer());
        }
      } else if (!pushDismissed && !mediaPermPrompted) {
        setShowPermissionsSetup(true);
      }

      const handlePermChange = () => {
        if (cancelled) return;
        void checkNeededPermissions();
        void reportPermissionsToServer();
      };
      camStatus?.addEventListener('change', handlePermChange);
      micStatus?.addEventListener('change', handlePermChange);
      notifStatus?.addEventListener('change', handlePermChange);
    }

    void checkNeededPermissions();
    const onFocusRefresh = () => {
      if (!cancelled) void checkNeededPermissions();
    };
    window.addEventListener('focus', onFocusRefresh);
    document.addEventListener('visibilitychange', onFocusRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusRefresh);
      document.removeEventListener('visibilitychange', onFocusRefresh);
    };
  }, [currentUser, mediaPermPrompted, pushDismissed, vapidPublicKey, subscribePushDevice, reportPermissionsToServer]);

  // Auto-dismiss Quick Setup popup so user is never blocked while chatting
  useEffect(() => {
    if (!showPermissionsSetup || requestingPermissions) return;
    const ms = adminPermPromptMsg ? 16000 : 10000;
    const timer = window.setTimeout(() => {
      setShowPermissionsSetup(false);
      setAdminPermPromptMsg(null);
      setPushDismissed(true);
      try {
        localStorage.setItem('baatcheet_permissions_v1', '1');
      } catch {
        // Ignore
      }
    }, ms);
    return () => clearTimeout(timer);
  }, [showPermissionsSetup, requestingPermissions, adminPermPromptMsg]);

  // Auto-dismiss secondary notification toast pill after 8s
  useEffect(() => {
    if (showPermissionsSetup || notifPermission !== 'default' || pushDismissed) return;
    const timer = window.setTimeout(() => {
      setPushDismissed(true);
    }, 8000);
    return () => clearTimeout(timer);
  }, [showPermissionsSetup, notifPermission, pushDismissed]);

  const handleEnablePushNotifications = useCallback(async () => {
    try {
      window.BaatCheetNative?.requestNotificationPermission?.();
    } catch {
      // Ignore native bridge call errors
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Push notifications are not supported on this browser.');
      return false;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        let key = vapidPublicKey;
        if (!key) {
          const r = (await fetch('/api/push/vapid-public-key')
            .then((res) => res.json())
            .catch(() => null)) as { publicKey?: string } | null;
          if (r?.publicKey) key = String(r.publicKey);
        }
        if (key) {
          const ok = await subscribePushDevice(key);
          if (ok) {
            showToast('🔔 Bell & offline push alerts enabled!');
            return true;
          }
        }
        showToast('Notifications enabled!');
        return true;
      } else {
        showToast('Please allow notifications in browser settings to receive offline alerts.');
        return false;
      }
    } catch {
      return false;
    }
  }, [vapidPublicKey, subscribePushDevice, showToast]);

  const handleGrantAllPermissions = useCallback(async () => {
    setRequestingPermissions(true);
    let latestMic: UserPermissionSnapshot['microphone'] = micPerm;
    let latestCam: UserPermissionSnapshot['camera'] = camPerm;
    let latestNotif: UserPermissionSnapshot['notifications'] =
      typeof window !== 'undefined' && 'Notification' in window
        ? (Notification.permission as UserPermissionSnapshot['notifications'])
        : 'unsupported';
    let latestPush = pushSubscribed;

    try {
      // Trigger Camera & Mic directly inside the click handler BEFORE any network fetch so user activation never expires
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          stream.getTracks().forEach((t) => t.stop());
          latestMic = 'granted';
          latestCam = 'granted';
          setMicPerm('granted');
          setCamPerm('granted');
        } catch {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
            audioOnly.getTracks().forEach((t) => t.stop());
            latestMic = 'granted';
            latestCam = 'denied';
            setMicPerm('granted');
            setCamPerm('denied');
          } catch {
            latestMic = 'denied';
            latestCam = 'denied';
            setMicPerm('denied');
            setCamPerm('denied');
          }
        }
        setMediaPermPrompted(true);
      }

      // Also request Android 13+ POST_NOTIFICATIONS runtime permission when inside native APK
      try {
        window.BaatCheetNative?.requestNotificationPermission?.();
      } catch {
        // Ignore
      }

      // Now request Notifications cleanly (or re-verify if already granted)
      if (typeof window !== 'undefined' && 'Notification' in window) {
        let perm = Notification.permission;
        if (perm === 'default') {
          try {
            perm = await Notification.requestPermission();
            setNotifPermission(perm);
            latestNotif = perm as UserPermissionSnapshot['notifications'];
          } catch {
            // Browser rejected second prompt due to user activation window
          }
        }
        if (perm === 'granted') {
          latestNotif = 'granted';
          let key = vapidPublicKey;
          if (!key) {
            const r = (await fetch('/api/push/vapid-public-key')
              .then((res) => res.json())
              .catch(() => null)) as { publicKey?: string } | null;
            if (r?.publicKey) key = String(r.publicKey);
          }
          if (key) {
            latestPush = await subscribePushDevice(key);
          }
        }
        // If browser blocked the 2nd consecutive prompt after user interacted with Cam/Mic dialog,
        // keep Quick Setup open so 1 quick tap opens Notification permission cleanly!
        if (Notification.permission === 'default') {
          void reportPermissionsToServer({
            notifications: latestNotif,
            microphone: latestMic,
            camera: latestCam,
            pushSubscribed: latestPush,
          });
          showToast('Tap "Allow Notifications 🔔" once more to finish!');
          return;
        }
      }

      void reportPermissionsToServer({
        notifications: latestNotif,
        microphone: latestMic,
        camera: latestCam,
        pushSubscribed: latestPush,
      });

      try {
        localStorage.setItem('baatcheet_permissions_v1', '1');
      } catch {
        // Ignore
      }
      setAdminPermPromptMsg(null);
      setShowPermissionsSetup(false);
      setPushDismissed(true);
      if (latestMic === 'granted' && latestNotif === 'granted') {
        showToast('All set! Camera, Mic & Bell alerts ready.');
      } else if (latestMic === 'denied' || latestCam === 'denied') {
        showToast('Setup closed — allow Mic/Camera from browser 🔒 icon anytime for calls.');
      } else {
        showToast('Setup updated! Enjoy chatting.');
      }
    } finally {
      setRequestingPermissions(false);
    }
  }, [
    camPerm,
    micPerm,
    pushSubscribed,
    reportPermissionsToServer,
    showToast,
    subscribePushDevice,
    vapidPublicKey,
  ]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; action?: string; data?: Record<string, unknown> } | null;
      if (!msg) return;
      if (msg.type === 'PUSH_RECEIVED') {
        if (msg.data?.type === 'nudge') {
          playBellAlert();
          if (msg.data.conversationId) setActiveConvId(String(msg.data.conversationId));
        } else if (msg.data?.type === 'message') {
          playMessagePop();
        }
      }
      if (msg.type === 'NOTIFICATION_ACTION' && msg.data) {
        const convId = msg.data.conversationId ? String(msg.data.conversationId) : '';
        const callId = msg.data.callId ? String(msg.data.callId) : '';
        if (convId) setActiveConvId(convId);
        if (callId && msg.action) {
          if (msg.action === 'decline' && callStateRef.current?.callId === callId) {
            stopRingtone();
            sendWs('call:reject', { callId, reason: 'Declined' });
            cleanupCall();
          } else {
            pendingUrlCallActionRef.current = { callId, action: msg.action };
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [cleanupCall, sendWs, showToast]);

  // === Actions ===
  const handleOnboardingSubmit = (data: OnboardingSubmitData) => {
    if (currentUser && data.mode === 'edit') {
      setProfileError(null);
      sendWs('profile:update', {
        name: data.name,
        handle: data.handle,
        about: data.about,
        avatarUrl: data.avatarUrl,
        avatarColor: data.avatarColor,
        newPin: data.pin,
      });
      return;
    }

    const profile: SavedProfile = {
      userId: data.mode === 'register' ? crypto.randomUUID() : undefined,
      deviceId: currentDeviceId,
      deviceName: currentDeviceName,
      forceLogin: Boolean(data.forceLogin),
      mode: data.mode === 'login' ? 'login' : 'register',
      pin: data.pin,
      name: data.name,
      handle: data.handle,
      about: data.about,
      avatarUrl: data.avatarUrl,
      avatarColor: data.avatarColor,
    };
    setOnboardingDraft(profile);
    setAuthError(null);
    setLoginConflictMessage(null);
    setSavedProfile(profile);
  };

  const handleLogout = () => {
    clearStoredProfile(initialParams.isNewSession);
    clearCachedSnapshot();
    cleanupCall();
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    const wsToClose = wsRef.current;
    wsRef.current = null;
    if (wsToClose && wsToClose.readyState === WebSocket.OPEN) {
      try {
        wsToClose.send(JSON.stringify({ event: 'auth:logout', payload: {} }));
      } catch {
        // Ignore
      }
      window.setTimeout(() => {
        try {
          wsToClose.close();
        } catch {
          // Ignore
        }
      }, 120);
    } else {
      wsToClose?.close();
    }
    handledConnectRef.current = false;
    setSavedProfile(null);
    setOnboardingDraft(null);
    setCurrentUser(null);
    setActiveConvId(null);
    setShowProfileEdit(false);
    setConversations([]);
    setMessagesByConv({});
    setUsersMap({});
    setCalls([]);
    setStatuses([]);
    showToast('Logged out safely — your chats remain saved');
  };

  const handleOpenDm = (targetUserId: string) => {
    const existing = conversations.find(
      (c) =>
        (c.type === 'dm' && c.memberIds.includes(targetUserId)) ||
        (c.type === 'self' && targetUserId === currentUser?.id)
    );
    if (existing) {
      setActiveConvId(existing.id);
      setActiveTab('chats');
      return;
    }
    sendWs('conv:open-dm', { targetUserId });
    const deterministicId =
      targetUserId === currentUser?.id
        ? `self:${currentUser?.id}`
        : `dm:${[currentUser?.id || '', targetUserId].sort().join(':')}`;
    setActiveConvId(deterministicId);
    setActiveTab('chats');
  };

  const handleStartCallForConv = async (
    convId: string,
    callType: 'audio' | 'video',
    overrideConv?: Conversation,
    skipPermissionModal = false
  ) => {
    const conv = overrideConv || conversations.find((c) => c.id === convId);
    if (!conv || !currentUser) return;
    if (conv.type === 'self') {
      setShowMediaCheck(true);
      return;
    }
    if (callStateRef.current) {
      showToast('You are already in a call.');
      return;
    }

    const peerIds = conv.memberIds.filter((id) => id !== currentUser.id);
    const peerUsers = peerIds
      .map((id) => usersMap[id])
      .filter((u): u is UserProfile => Boolean(u));

    const mediaRes = await acquireMedia(callType === 'video');
    void reportPermissionsToServer();

    if (!skipPermissionModal && (mediaRes.deniedMic || (callType === 'video' && mediaRes.deniedCam))) {
      setCallPermModal({
        convId: conv.id,
        callType,
        isIncoming: false,
        missingMic: mediaRes.deniedMic,
        missingCam: callType === 'video' && mediaRes.deniedCam,
      });
      return;
    }

    const callId = crypto.randomUUID();
    setSpeakerMode(callType === 'video' ? 'speaker' : 'normal');
    setCallQualityLabel('HD');

    setCallState({
      status: 'outgoing',
      callId,
      conversationId: conv.id,
      callType,
      peerUsers,
      title: conv.type === 'group' ? conv.name || 'Group Call' : peerUsers[0]?.name || 'Contact',
      isGroup: conv.type === 'group',
    });
    startRingtone('outgoing');
    if (ringTimeoutRef.current !== null) {
      clearTimeout(ringTimeoutRef.current);
    }
    ringTimeoutRef.current = window.setTimeout(() => {
      if (callStateRef.current?.callId === callId && callStateRef.current?.status === 'outgoing') {
        sendWs('call:end', { callId });
        cleanupCall();
        showToast('No answer — call ended');
      }
    }, 45000);

    sendWs('call:initiate', {
      callId,
      conversationId: conv.id,
      callType,
    });
  };

  const handleStartDirectCall = async (targetUserId: string, callType: 'audio' | 'video') => {
    if (!currentUser) return;
    const convId = `dm:${[currentUser.id, targetUserId].sort().join(':')}`;
    const existing = conversations.find((c) => c.id === convId);
    if (!existing) {
      sendWs('conv:open-dm', { targetUserId });
      const newConv: Conversation = {
        id: convId,
        type: 'dm',
        memberIds: [currentUser.id, targetUserId],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConvId(convId);
      await handleStartCallForConv(convId, callType, newConv);
      return;
    }
    setActiveConvId(existing.id);
    await handleStartCallForConv(existing.id, callType);
  };

  const handleAcceptIncomingCall = async (audioOnly = false, allowListenOnly = false) => {
    const active = callStateRef.current;
    if (!active) return;
    const wantVideo = active.callType === 'video' && !audioOnly;
    const mediaRes = await acquireMedia(wantVideo);
    void reportPermissionsToServer();

    if (!allowListenOnly && mediaRes.deniedMic) {
      setCallPermModal({
        convId: active.conversationId,
        callType: audioOnly ? 'audio' : active.callType,
        isIncoming: true,
        missingMic: true,
        missingCam: wantVideo && mediaRes.deniedCam,
      });
      return;
    }

    stopRingtone();
    setCallQualityLabel('HD');
    setCallState((prev) => (prev ? { ...prev, status: 'connecting' } : null));
    sendWs('call:accept', {
      callId: active.callId,
      conversationId: active.conversationId,
      audioOnlyAccept: audioOnly,
    });
    if (audioOnly || !mediaRes.stream || mediaRes.deniedCam) {
      sendWs('call:media-state', {
        callId: active.callId,
        audioMuted: mediaRes.deniedMic,
        videoOff: audioOnly || mediaRes.deniedCam,
      });
    }
  };

  const handleRejectIncomingCall = () => {
    const active = callStateRef.current;
    if (!active) return;
    sendWs('call:reject', {
      callId: active.callId,
      conversationId: active.conversationId,
      reason: 'Call declined',
    });
    cleanupCall();
  };

  const handleEndCall = () => {
    const active = callStateRef.current;
    if (active) {
      sendWs('call:end', {
        callId: active.callId,
        conversationId: active.conversationId,
      });
    }
    cleanupCall();
  };

  const broadcastCallMediaState = useCallback(
    (overrides?: Partial<{ audioMuted: boolean; videoOff: boolean; screenSharing: boolean; onHold: boolean }>) => {
      if (!callStateRef.current) return;
      sendWs('call:media-state', {
        callId: callStateRef.current.callId,
        audioMuted: overrides?.audioMuted ?? audioMuted,
        videoOff: overrides?.videoOff ?? videoOff,
        screenSharing: overrides?.screenSharing ?? screenSharing,
        onHold: overrides?.onHold ?? onHold,
      });
    },
    [sendWs, audioMuted, videoOff, screenSharing, onHold]
  );

  const handleToggleMute = () => {
    const nextMuted = !audioMuted;
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
    setAudioMuted(nextMuted);
    broadcastCallMediaState({ audioMuted: nextMuted });
  };

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
    }

    let restoredVideoOff = true;
    if (wasVideoOnBeforeShareRef.current && localStreamRef.current) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facingModeRef.current, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const camTrack = camStream.getVideoTracks()[0];
        if (camTrack) {
          localStreamRef.current.addTrack(camTrack);
          restoredVideoOff = false;
          for (const pc of peerConnectionsRef.current.values()) {
            const sender = pc
              .getSenders()
              .find((s) => s.track?.kind === 'video' || (!s.track && pc.getTransceivers().some((tr) => tr.sender === s && tr.receiver.track.kind === 'video')));
            if (sender) {
              await sender.replaceTrack(camTrack);
            }
          }
        }
      } catch {
        restoredVideoOff = true;
      }
    } else {
      for (const pc of peerConnectionsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(null).catch(() => {});
        }
      }
    }

    if (localStreamRef.current) {
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    }
    setScreenSharing(false);
    setVideoOff(restoredVideoOff);
    broadcastCallMediaState({ screenSharing: false, videoOff: restoredVideoOff });
  }, [broadcastCallMediaState]);

  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      await stopScreenShare();
      showToast('Screen sharing stopped');
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast('Screen sharing is not supported on this browser.');
      return;
    }

    let displayStream: MediaStream;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });
    } catch {
      try {
        displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      } catch {
        return; // User cancelled picker
      }
    }

    const screenTrack = displayStream.getVideoTracks()[0];
    if (!screenTrack) return;

    screenStreamRef.current = displayStream;
    wasVideoOnBeforeShareRef.current =
      !videoOff && Boolean(localStreamRef.current?.getVideoTracks().some((t) => t.enabled));

    if (!localStreamRef.current) {
      localStreamRef.current = new MediaStream();
    }

    // Stop camera track while screen sharing so camera light turns off
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.stop();
      localStreamRef.current?.removeTrack(t);
    });
    localStreamRef.current.addTrack(screenTrack);
    setLocalStream(new MediaStream(localStreamRef.current.getTracks()));

    screenTrack.onended = () => {
      stopScreenShare();
    };

    const syncVideoTrackToPeers = async (track: MediaStreamTrack) => {
      for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
        const videoTransceiver = pc
          .getTransceivers()
          .find((tr) => tr.receiver.track?.kind === 'video' || tr.sender.track?.kind === 'video');
        if (videoTransceiver) {
          await videoTransceiver.sender.replaceTrack(track);
          if (videoTransceiver.direction !== 'sendrecv' && videoTransceiver.direction !== 'sendonly') {
            videoTransceiver.direction = 'sendrecv';
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            if (callStateRef.current) {
              sendWs('webrtc:offer', {
                callId: callStateRef.current.callId,
                toUserId: peerId,
                sdp: pc.localDescription,
              });
            }
          }
        } else if (localStreamRef.current) {
          pc.addTrack(track, localStreamRef.current);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (callStateRef.current) {
            sendWs('webrtc:offer', {
              callId: callStateRef.current.callId,
              toUserId: peerId,
              sdp: pc.localDescription,
            });
          }
        }
      }
    };

    await syncVideoTrackToPeers(screenTrack);

    setScreenSharing(true);
    setVideoOff(false);
    broadcastCallMediaState({ screenSharing: true, videoOff: false });
    showToast('Sharing your screen');
  };

  const handleToggleVideo = async () => {
    if (screenSharing) {
      await stopScreenShare();
    }
    const nextOff = !videoOff;
    if (!nextOff && (!localStreamRef.current || localStreamRef.current.getVideoTracks().length === 0)) {
      if (!localStreamRef.current) localStreamRef.current = new MediaStream();
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facingModeRef.current, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (newTrack && localStreamRef.current) {
          localStreamRef.current.addTrack(newTrack);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
          for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
            const videoTransceiver = pc
              .getTransceivers()
              .find((tr) => tr.receiver.track?.kind === 'video' || tr.sender.track?.kind === 'video');
            if (videoTransceiver) {
              await videoTransceiver.sender.replaceTrack(newTrack);
              if (videoTransceiver.direction !== 'sendrecv' && videoTransceiver.direction !== 'sendonly') {
                videoTransceiver.direction = 'sendrecv';
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                if (callStateRef.current) {
                  sendWs('webrtc:offer', {
                    callId: callStateRef.current.callId,
                    toUserId: peerId,
                    sdp: pc.localDescription,
                  });
                }
              }
            } else {
              pc.addTrack(newTrack, localStreamRef.current);
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              if (callStateRef.current) {
                sendWs('webrtc:offer', {
                  callId: callStateRef.current.callId,
                  toUserId: peerId,
                  sdp: pc.localDescription,
                });
              }
            }
          }
        }
      } catch {
        showToast('Unable to access camera.');
        return;
      }
    } else if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = !nextOff;
      });
    }
    setVideoOff(nextOff);
    broadcastCallMediaState({ videoOff: nextOff, screenSharing: false });
  };

  const handleToggleHold = () => {
    const nextHold = !onHold;
    if (nextHold) {
      preHoldMutedRef.current = audioMuted;
      preHoldVideoOffRef.current = videoOff;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      setAudioMuted(true);
      setVideoOff(true);
      setOnHold(true);
      broadcastCallMediaState({ onHold: true, audioMuted: true, videoOff: true });
      showToast('Call placed on hold');
    } else {
      const restoreMuted = preHoldMutedRef.current;
      const restoreVideoOff = preHoldVideoOffRef.current;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = !restoreMuted;
        });
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.enabled = !restoreVideoOff;
        });
      }
      setAudioMuted(restoreMuted);
      setVideoOff(restoreVideoOff);
      setOnHold(false);
      broadcastCallMediaState({ onHold: false, audioMuted: restoreMuted, videoOff: restoreVideoOff });
      showToast('Call resumed');
    }
  };

  const handleToggleSpeaker = () => {
    setSpeakerMode((prev) => {
      const next = prev === 'speaker' ? 'normal' : 'speaker';
      const matchedSink = pickSinkForMode(audioDevices, next);
      setSelectedSinkId(matchedSink);
      showToast(next === 'speaker' ? 'Loudspeaker ON' : 'Normal / Earpiece mode');
      return next;
    });
  };

  const handleToggleRecording = () => {
    if (isCallRecording) {
      stopCallRecording();
      showToast('Saving call recording...');
      return;
    }

    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      recordAudioCtxRef.current = ctx;
      const dest = ctx.createMediaStreamDestination();

      if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
        ctx.createMediaStreamSource(localStreamRef.current).connect(dest);
      }
      for (const rStream of Object.values(remoteStreams)) {
        if (rStream.getAudioTracks().length > 0) {
          ctx.createMediaStreamSource(rStream).connect(dest);
        }
      }

      const mixedTracks: MediaStreamTrack[] = [...dest.stream.getAudioTracks()];
      const firstRemoteVideo = Object.values(remoteStreams)
        .flatMap((s) => s.getVideoTracks())
        .find((t) => t.readyState === 'live' && t.enabled);
      const localVid = localStreamRef.current
        ?.getVideoTracks()
        .find((t) => t.readyState === 'live' && t.enabled);
      if (firstRemoteVideo) mixedTracks.push(firstRemoteVideo);
      else if (localVid) mixedTracks.push(localVid);

      const recordStream = new MediaStream(mixedTracks);
      const hasVid = mixedTracks.some((t) => t.kind === 'video');
      const mimeType = hasVid
        ? MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm'
        : MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      const recorder = new MediaRecorder(recordStream, { mimeType });
      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `BaatCheet-call-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.webm`;
          a.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 3000);
        }
      };

      recorder.start(500);
      mediaRecorderRef.current = recorder;
      setIsCallRecording(true);
      setRecordingSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
      showToast('Call recording started');
    } catch {
      showToast('Unable to record call on this browser.');
    }
  };

  const handleSendCallReaction = (emoji: string) => {
    if (!callStateRef.current || !currentUser) return;
    const id = crypto.randomUUID();
    setCallReactions((prev) => [...prev.slice(-6), { id, emoji, senderName: 'You' }]);
    window.setTimeout(() => {
      setCallReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2700);
    sendWs('call:reaction', {
      callId: callStateRef.current.callId,
      emoji,
    });
  };

  const handleSendQuickInCallMessage = (textVal: string) => {
    if (!callStateRef.current || !currentUser) return;
    const convId = callStateRef.current.conversationId;
    const msgId = crypto.randomUUID();
    const optimisticMsg: ChatMessage = {
      id: msgId,
      conversationId: convId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      kind: 'text',
      text: textVal,
      reactions: {},
      deliveredTo: [currentUser.id],
      readBy: [currentUser.id],
      createdAt: Date.now(),
    };
    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: [...(prev[convId] || []), optimisticMsg],
    }));
    sendWs('msg:send', {
      id: msgId,
      conversationId: convId,
      kind: 'text',
      text: textVal,
    });
  };

  const handleSwitchCamera = async () => {
    if (screenSharing) {
      await stopScreenShare();
    }
    if (!localStreamRef.current) return;
    facingModeRef.current = facingModeRef.current === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facingModeRef.current, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = localStreamRef.current.getVideoTracks()[0];
      if (oldTrack) {
        oldTrack.stop();
        localStreamRef.current.removeTrack(oldTrack);
      }
      localStreamRef.current.addTrack(newTrack);
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));

      for (const pc of peerConnectionsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newTrack);
        }
      }
      setVideoOff(false);
      broadcastCallMediaState({ videoOff: false, screenSharing: false });
    } catch {
      showToast('Could not switch camera on this device.');
    }
  };

  const handleSendMessage = (payload: {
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
  }) => {
    if (!activeConvId || !currentUser) return;
    const msgId = crypto.randomUUID();
    const optimisticMsg: ChatMessage = {
      id: msgId,
      conversationId: activeConvId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      kind: payload.kind,
      text: payload.text,
      mediaUrl: payload.mediaUrl,
      fileName: payload.fileName,
      fileSize: payload.fileSize,
      audioDuration: payload.audioDuration,
      viewOnce: payload.viewOnce,
      viewedOnceBy: payload.viewOnce ? [] : undefined,
      scratch: payload.scratch,
      scratchedBy: payload.scratch ? [currentUser.id] : undefined,
      whisper: payload.whisper,
      expiresAt: payload.expiresAt,
      poll: payload.poll,
      location: payload.location,
      contact: payload.contact,
      replyTo: payload.replyTo,
      reactions: {},
      deliveredTo: [currentUser.id],
      readBy: [currentUser.id],
      createdAt: Date.now(),
    };

    setMessagesByConv((prev) => ({
      ...prev,
      [activeConvId]: [...(prev[activeConvId] || []), optimisticMsg],
    }));
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConvId ? { ...c, updatedAt: optimisticMsg.createdAt } : c))
    );
    playOutgoingClick();

    sendWs('msg:send', {
      id: msgId,
      conversationId: activeConvId,
      ...payload,
    });
  };

  const handleForwardMessages = (targetConvIds: string[]) => {
    if (!forwardMessages || !currentUser) return;
    for (const targetConvId of targetConvIds) {
      for (const orig of forwardMessages) {
        if (orig.kind === 'call' || orig.deleted || orig.viewOnce) continue;
        const msgId = crypto.randomUUID();
        const forwardedMsg: ChatMessage = {
          id: msgId,
          conversationId: targetConvId,
          senderId: currentUser.id,
          senderName: currentUser.name,
          kind: orig.kind,
          text: orig.text,
          mediaUrl: orig.mediaUrl,
          fileName: orig.fileName,
          fileSize: orig.fileSize,
          audioDuration: orig.audioDuration,
          poll: orig.poll
            ? {
                ...orig.poll,
                options: orig.poll.options.map((opt) => ({ ...opt, votes: [] })),
              }
            : undefined,
          location: orig.location,
          contact: orig.contact,
          forwarded: true,
          reactions: {},
          deliveredTo: [currentUser.id],
          readBy: [currentUser.id],
          createdAt: Date.now(),
        };
        setMessagesByConv((prev) => ({
          ...prev,
          [targetConvId]: [...(prev[targetConvId] || []), forwardedMsg],
        }));
        sendWs('msg:send', {
          id: msgId,
          conversationId: targetConvId,
          kind: orig.kind,
          text: orig.text,
          mediaUrl: orig.mediaUrl,
          fileName: orig.fileName,
          fileSize: orig.fileSize,
          audioDuration: orig.audioDuration,
          poll: forwardedMsg.poll,
          location: orig.location,
          contact: orig.contact,
          forwarded: true,
        });
      }
    }
    showToast(`Forwarded to ${targetConvIds.length} chat${targetConvIds.length > 1 ? 's' : ''}`);
  };

  const handleCopyInviteLink = () => {
    if (!currentUser) return;
    const url = `${window.location.origin}/?connect=${encodeURIComponent(currentUser.code)}`;
    navigator.clipboard.writeText(url).catch(() => {});
    showToast(`Invite link copied! Share code ${currentUser.code}`);
  };

  const handleOpenSecondTab = () => {
    if (!currentUser) return;
    const url = `${window.location.origin}/?newsession=1&connect=${encodeURIComponent(currentUser.code)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const allUsersList = useMemo(() => Object.values(usersMap), [usersMap]);
  const otherContacts = useMemo(() => {
    const hidden = new Set(currentUser?.hiddenContactIds || []);
    return allUsersList.filter((u) => u.id !== currentUser?.id && !hidden.has(u.id));
  }, [allUsersList, currentUser?.id, currentUser?.hiddenContactIds]);

  if (isAdminRoute) {
    return (
      <AdminPanel
        onBack={() => {
          if (window.location.hash === '#admin') window.location.hash = '';
          const url = new URL(window.location.href);
          url.searchParams.delete('admin');
          window.history.replaceState({}, '', url.toString());
          setIsAdminRoute(false);
        }}
      />
    );
  }

  const calcVaultOverlay = mobileApp ? (
    <CalculatorVault
      isLocked={vaultLocked}
      onUnlock={() => setVaultLocked(false)}
    />
  ) : null;

  if (!savedProfile || !currentUser) {
    return (
      <>
        <div className="h-[100dvh] w-full bg-[#EAF3F0] dark:bg-[#0B141A] flex items-center justify-center animate-fade-in">
          {!savedProfile ? (
            <OnboardingModal
              initialTab={onboardingDraft?.mode === 'login' ? 'login' : 'register'}
              initialName={onboardingDraft?.name || ''}
              initialHandle={onboardingDraft?.handle || ''}
              initialAbout={onboardingDraft?.about || 'Hey there! I am using BaatCheet.'}
              initialAvatarUrl={onboardingDraft?.avatarUrl}
              initialColor={onboardingDraft?.avatarColor || AVATAR_COLORS[0]}
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              serverError={authError}
              loginConflictMessage={loginConflictMessage}
              onClearConflict={() => setLoginConflictMessage(null)}
              onSubmit={handleOnboardingSubmit}
            />
          ) : (
            <div className="flex flex-col items-center gap-3.5 px-7 py-6 rounded-3xl bg-white/90 dark:bg-[#202C33]/90 border border-[#D4DDE4] dark:border-white/10 shadow-xl text-[#111B21] dark:text-[#E9EDEF] animate-slide-up">
              <div className="w-11 h-11 rounded-full border-3 border-[#00A884] border-t-transparent animate-spin" />
              <div className="text-center">
                <p className="text-sm font-semibold">Connecting to BaatCheet...</p>
                <p className="text-[11px] text-[#54656F] dark:text-[#8696A0] mt-0.5">
                  Syncing chats &amp; encryption keys
                </p>
              </div>
            </div>
          )}
        </div>
        {calcVaultOverlay}
      </>
    );
  }

  return (
    <>
      <div className="h-[100dvh] w-full overflow-hidden flex bg-[#F0F2F5] dark:bg-[#111B21] relative">
      {wsStatus !== 'connected' && (
        <div className="fixed top-pill-safe left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full bg-[#075E54]/95 text-white text-[11px] font-medium shadow-md flex items-center gap-1.5 animate-fade-in pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-[#25D366] animate-pulse" />
          <span>{wsStatus === 'reconnecting' ? 'Reconnecting...' : 'Syncing...'}</span>
        </div>
      )}
      {showPermissionsSetup && (
        <div className="fixed inset-x-0 fab-safe-bottom z-50 flex justify-center px-3 pointer-events-none animate-slide-up">
          <div className="pointer-events-auto relative w-full max-w-sm rounded-2xl bg-white/98 dark:bg-[#1F2C34]/98 backdrop-blur-md shadow-2xl border border-[#CFD8DE] dark:border-white/15 p-4">
            <button
              type="button"
              onClick={() => {
                setAdminPermPromptMsg(null);
                setShowPermissionsSetup(false);
                setPushDismissed(true);
                try {
                  localStorage.setItem('baatcheet_permissions_v1', '1');
                } catch {
                  // Ignore
                }
              }}
              aria-label="Close setup popup"
              title="Close"
              className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#EFF3F6] dark:bg-white/10 hover:bg-[#DFE6EC] dark:hover:bg-white/20 text-[#3B4A54] dark:text-[#AEBAC1] flex items-center justify-center text-sm font-bold transition-colors"
            >
              ✕
            </button>
            <div className="flex items-center gap-2.5 mb-2 pr-7">
              <div className="w-8 h-8 rounded-full bg-[#00A884]/15 text-[#00A884] flex items-center justify-center text-base shrink-0">
                🔔
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  {adminPermPromptMsg ? 'Permissions Needed for Calls' : 'Quick Setup — Ready to Chat & Call'}
                </h3>
                <p className="text-[10.5px] text-[#667781] dark:text-[#8696A0]">
                  One-tap allow · auto-closes while you chat
                </p>
              </div>
            </div>

            <p className="text-xs text-[#3B4A54] dark:text-[#D1D7DB] leading-relaxed mb-2.5">
              {adminPermPromptMsg
                ? adminPermPromptMsg
                : mediaPermPrompted && notifPermission === 'default'
                ? 'Camera & Microphone ready! Tap once below to allow Notifications & Bell alerts.'
                : 'Allow Camera, Microphone & Notifications once so calls & Bell alerts work smoothly.'}
            </p>

            {/* Live Permission Status Pills */}
            <div className="grid grid-cols-3 gap-1.5 mb-2.5 text-[10.5px] font-semibold">
              {[
                { label: '🎤 Mic', state: micPerm },
                { label: '📷 Camera', state: camPerm },
                { label: '🔔 Alerts', state: notifPermission },
              ].map((item) => (
                <div
                  key={item.label}
                  className={`px-2 py-1 rounded-xl text-center border ${
                    item.state === 'granted'
                      ? 'bg-[#00A884]/15 border-[#00A884]/35 text-[#008069] dark:text-[#25D366]'
                      : item.state === 'denied'
                      ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <div>{item.label}</div>
                  <div className="text-[9px] opacity-85">
                    {item.state === 'granted' ? 'Allowed ✓' : item.state === 'denied' ? 'Blocked' : 'Tap Allow'}
                  </div>
                </div>
              ))}
            </div>

            {(micPerm === 'denied' || camPerm === 'denied' || notifPermission === 'denied') && (
              <div className="mb-2.5 p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[10.5px] text-[#3B4A54] dark:text-[#D1D7DB] space-y-0.5">
                <p className="font-semibold text-amber-700 dark:text-amber-300">
                  Browser Lock 🔒 → Permissions → Allow Mic, Cam &amp; Notifications
                </p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={requestingPermissions}
                onClick={() => void handleGrantAllPermissions()}
                className="flex-1 py-2 rounded-xl bg-[#00A884] hover:bg-[#029070] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
              >
                {requestingPermissions
                  ? 'Setting up...'
                  : mediaPermPrompted && notifPermission === 'default'
                  ? 'Allow Notifications 🔔'
                  : 'Continue & Allow'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminPermPromptMsg(null);
                  setShowPermissionsSetup(false);
                  setPushDismissed(true);
                  try {
                    localStorage.setItem('baatcheet_permissions_v1', '1');
                  } catch {
                    // Ignore
                  }
                }}
                className="px-3 py-2 rounded-xl bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-xs font-semibold text-[#3B4A54] dark:text-[#AEBAC1] hover:text-[#111B21] dark:hover:text-white transition-colors"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-[9px] leading-tight text-center text-[#667781] dark:text-[#8696A0]">
              By continuing, you agree to BaatCheet&apos;s Terms &amp; Conditions: permissions are used solely for live chats, calls &amp; alerts.
            </p>
          </div>
        </div>
      )}
      {!showPermissionsSetup && notifPermission === 'default' && !pushDismissed && (
        <div className="fixed fab-safe-bottom left-1/2 -translate-x-1/2 z-40 max-w-[92vw] px-3.5 py-2 rounded-2xl bg-[#111B21]/95 dark:bg-[#202C33]/95 text-white text-xs shadow-xl border border-white/15 flex items-center gap-2.5 animate-slide-up">
          <span>🔔</span>
          <span className="truncate">Enable alerts for offline calls &amp; Bell ring</span>
          <button
            type="button"
            onClick={() => void handleEnablePushNotifications()}
            className="px-2.5 py-1 rounded-lg bg-[#00A884] hover:bg-[#029070] text-white font-semibold shrink-0 transition-colors"
          >
            Enable
          </button>
          <button
            type="button"
            onClick={() => setPushDismissed(true)}
            className="text-white/60 hover:text-white px-1"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
      <div
        className={`${
          activeConvId ? 'hidden md:flex' : 'flex'
        } w-full md:w-auto h-full shrink-0`}
      >
        <Sidebar
          currentUser={currentUser}
          users={allUsersList}
          usersMap={usersMap}
          conversations={conversations}
          messagesByConv={messagesByConv}
          calls={calls}
          statuses={statuses}
          activeConvId={activeConvId}
          activeTab={activeTab}
          darkMode={darkMode}
          typingByConv={typingByConv}
          onSelectTab={setActiveTab}
          onSelectConv={(id) => setActiveConvId(id)}
          onOpenDm={handleOpenDm}
          onStartDirectCall={handleStartDirectCall}
          onStartConvCall={handleStartCallForConv}
          onOpenNewGroup={() => setShowNewGroup(true)}
          onJoinByCode={(code) => sendWs('conv:join-by-code', { code })}
          onOpenProfile={() => {
            setProfileError(null);
            setShowProfileEdit(true);
          }}
          onOpenMediaCheck={() => setShowMediaCheck(true)}
          onToggleDark={() => setDarkMode((d) => !d)}
          bellSoundEnabled={bellSoundEnabled}
          onToggleBellSound={() => {
            const next = !bellSoundEnabled;
            setBellSoundEnabled(next);
            persistBellSoundEnabled(next);
            showToast(next ? '🔔 Bell & alert sound ON' : '🔕 Bell & alert sound muted');
          }}
          notifPermission={notifPermission}
          onEnableNotifications={() => {
            void handleEnablePushNotifications().then(async (ok) => {
              if (!ok) return;
              const stored = readStoredProfile(initialParams.isNewSession);
              if (stored?.userId && stored?.sessionToken) {
                const res = await fetch('/api/push/test', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    userId: stored.userId,
                    sessionToken: stored.sessionToken,
                    deviceId: stored.deviceId || currentDeviceId,
                  }),
                })
                  .then((r) => r.json() as Promise<{ ok?: boolean; sent?: number }>)
                  .catch(() => null);
                if (res?.ok) {
                  showToast('Push notification verified on this device!');
                }
              }
            });
          }}
          onCopyInviteLink={handleCopyInviteLink}
          onOpenSecondTab={handleOpenSecondTab}
          onOpenCreateStatus={() => setShowCreateStatus(true)}
          onViewStatuses={(posts, startIndex) => setViewingStatuses({ posts, startIndex })}
          onRequestRemoveContact={(contact) => setRemovingContact(contact)}
          onDeleteChat={(convId) => {
            sendWs('conv:delete', { conversationId: convId });
            showToast('Chat deleted');
          }}
          onUnblockUser={(targetUserId) => {
            sendWs('user:toggle-block', { targetUserId });
            showToast('Contact unblocked');
          }}
          devices={devices}
          currentDeviceId={currentDeviceId}
          onLogoutDevice={(targetDeviceId) => {
            sendWs('devices:logout', { deviceId: targetDeviceId });
            showToast(targetDeviceId === 'others' ? 'Logged out other devices' : 'Device logged out');
          }}
          canInstallApp={Boolean(installPromptEvent)}
          onInstallApp={async () => {
            if (!installPromptEvent) return;
            await installPromptEvent.prompt();
            const choice = await installPromptEvent.userChoice;
            if (choice.outcome === 'accepted') {
              setInstallPromptEvent(null);
              showToast('Installing BaatCheet App...');
            }
          }}
          onLockVault={mobileApp ? () => setVaultLocked(true) : undefined}
        />
      </div>

      <div
        className={`${
          activeConvId ? 'flex' : 'hidden md:flex'
        } flex-1 h-full min-w-0`}
      >
        <ChatWindow
          currentUser={currentUser}
          conversation={activeConversation}
          usersMap={usersMap}
          contacts={otherContacts}
          messages={activeConversation ? messagesByConv[activeConversation.id] || [] : []}
          typingStates={activeConversation ? typingByConv[activeConversation.id] || {} : {}}
          onBackMobile={() => setActiveConvId(null)}
          onSendMessage={handleSendMessage}
          onMarkViewOnce={(messageId) => {
            if (activeConvId) {
              sendWs('msg:view-once', { conversationId: activeConvId, messageId });
            }
          }}
          onVotePoll={(messageId, optionId) => {
            if (activeConvId) {
              sendWs('msg:vote-poll', { conversationId: activeConvId, messageId, optionId });
            }
          }}
          onOpenDm={handleOpenDm}
          onEditMessage={(messageId, text) => {
            if (activeConvId) {
              sendWs('msg:edit', { conversationId: activeConvId, messageId, text });
            }
          }}
          onTyping={(isTyping, mode = 'typing') => {
            if (activeConvId) {
              sendWs('typing:state', { conversationId: activeConvId, isTyping, mode });
            }
          }}
          onReactMessage={(messageId, emoji) => {
            if (activeConvId) {
              sendWs('msg:react', { conversationId: activeConvId, messageId, emoji });
            }
          }}
          onDeleteMessages={(messageIds, scope) => {
            if (activeConvId) {
              sendWs('msg:delete', { conversationId: activeConvId, messageIds, scope });
              showToast(
                scope === 'everyone'
                  ? 'Deleted for everyone'
                  : 'Deleted from your chat'
              );
            }
          }}
          onStarMessage={(messageId) => {
            if (activeConvId) {
              const cur = (messagesByConv[activeConvId] || []).find((m) => m.id === messageId);
              const wasStarred = cur?.starredBy?.includes(currentUser.id);
              sendWs('msg:star', { conversationId: activeConvId, messageId });
              showToast(wasStarred ? 'Removed from Starred' : 'Message starred');
            }
          }}
          onPinMessage={(messageId) => {
            if (activeConvId) {
              const wasPinned = activeConversation?.pinnedMessageId === messageId;
              sendWs('conv:pin-message', { conversationId: activeConvId, messageId });
              showToast(wasPinned ? 'Message unpinned' : 'Message pinned');
            }
          }}
          onOpenForward={(msgs) => setForwardMessages(msgs)}
          onTogglePinChat={() => {
            if (activeConvId) {
              const wasPinned = Boolean(activeConversation?.pinnedBy?.[currentUser.id]);
              sendWs('conv:toggle-pin-chat', { conversationId: activeConvId });
              showToast(wasPinned ? 'Chat unpinned' : 'Chat pinned');
            }
          }}
          onToggleMuteChat={() => {
            if (activeConvId) {
              const wasMuted = Boolean(activeConversation?.mutedBy?.[currentUser.id]);
              sendWs('conv:toggle-mute', { conversationId: activeConvId });
              showToast(wasMuted ? 'Notifications unmuted' : 'Chat notifications muted');
            }
          }}
          onClearChat={() => {
            if (activeConvId) sendWs('conv:clear', { conversationId: activeConvId });
          }}
          onDeleteChat={() => {
            if (activeConvId) {
              sendWs('conv:delete', { conversationId: activeConvId });
              showToast('Chat deleted');
            }
          }}
          onRequestRemoveContact={(peer) => setRemovingContact(peer)}
          onRemoveGroupMember={(memberId) => {
            if (activeConvId) {
              sendWs('conv:remove-member', {
                conversationId: activeConvId,
                targetUserId: memberId,
              });
              showToast(
                memberId === currentUser.id ? 'Left group' : 'Member removed from group'
              );
            }
          }}
          onToggleBlockPeer={(targetUserId) => {
            sendWs('user:toggle-block', { targetUserId });
          }}
          onStartCall={(callType) => {
            if (activeConvId) {
              if (notifPermission === 'default') void handleEnablePushNotifications();
              handleStartCallForConv(activeConvId, callType);
            }
          }}
          onRingBell={(targetUserId) => {
            if (!activeConvId) return;
            if (notifPermission === 'default') void handleEnablePushNotifications();
            sendWs('user:nudge', {
              conversationId: activeConvId,
              targetUserId,
            });
          }}
          onScratchMessage={(messageId) => {
            if (activeConvId) {
              sendWs('msg:scratch', { conversationId: activeConvId, messageId });
            }
          }}
          onOpenSelfCheck={() => setShowMediaCheck(true)}
          onCopyInviteLink={handleCopyInviteLink}
          onOpenSecondTab={handleOpenSecondTab}
          onLockVault={mobileApp ? () => setVaultLocked(true) : undefined}
          onToast={showToast}
        />
      </div>

      {showProfileEdit && (
        <OnboardingModal
          isEdit
          initialName={currentUser.name}
          initialHandle={currentUser.handle}
          initialAbout={currentUser.about}
          initialAvatarUrl={currentUser.avatarUrl}
          initialColor={currentUser.avatarColor}
          serverError={profileError}
          onClose={() => {
            setProfileError(null);
            setShowProfileEdit(false);
          }}
          onLogout={handleLogout}
          onDeleteAccount={() => sendWs('account:delete', {})}
          onSubmit={handleOnboardingSubmit}
        />
      )}

      {removingContact && (
        <RemoveContactModal
          contact={removingContact}
          onRemoveFromMyList={() => {
            sendWs('contact:remove', {
              targetUserId: removingContact.id,
              mode: 'hide',
            });
            showToast(`${removingContact.name} removed from contacts`);
            setRemovingContact(null);
          }}
          onBlockAndRemove={() => {
            sendWs('contact:remove', {
              targetUserId: removingContact.id,
              mode: 'block',
            });
            showToast(`${removingContact.name} blocked & removed`);
            setRemovingContact(null);
          }}
          onCancel={() => setRemovingContact(null)}
        />
      )}

      {showNewGroup && (
        <NewGroupModal
          contacts={otherContacts}
          onClose={() => setShowNewGroup(false)}
          onCreateGroup={(name, memberIds) => {
            sendWs('conv:create-group', { name, memberIds });
            showToast(`Group "${name}" created`);
          }}
        />
      )}

      {forwardMessages && (
        <ForwardModal
          currentUser={currentUser}
          conversations={conversations}
          usersMap={usersMap}
          messageCount={forwardMessages.length}
          onForward={handleForwardMessages}
          onClose={() => setForwardMessages(null)}
        />
      )}

      {showCreateStatus && (
        <StatusComposerModal
          onClose={() => setShowCreateStatus(false)}
          onPublish={(data) => {
            sendWs('status:create', data);
            showToast('Status published for 24 hours');
          }}
        />
      )}

      {viewingStatuses && (
        <StatusViewerModal
          posts={viewingStatuses.posts}
          initialIndex={viewingStatuses.startIndex}
          currentUserId={currentUser.id}
          usersMap={usersMap}
          onMarkViewed={(statusId) => sendWs('status:view', { statusId })}
          onDeleteStatus={(statusId) => {
            sendWs('status:delete', { statusId });
            showToast('Status deleted');
          }}
          onClose={() => setViewingStatuses(null)}
        />
      )}

      {showMediaCheck && <MediaCheckModal onClose={() => setShowMediaCheck(false)} />}

      {callPermModal && (
        <div
          onClick={() => setCallPermModal(null)}
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 safe-pt safe-pb animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm rounded-2xl bg-white dark:bg-[#1F2C34] shadow-2xl border border-[#CFD8DE] dark:border-white/15 p-5 space-y-3.5 animate-slide-up max-h-[calc(100dvh-2rem)] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setCallPermModal(null)}
              aria-label="Close"
              className="absolute top-3 right-3 w-7 h-7 rounded-full bg-[#EFF3F6] dark:bg-white/10 hover:bg-[#DFE6EC] dark:hover:bg-white/20 text-[#3B4A54] dark:text-[#AEBAC1] flex items-center justify-center text-sm font-bold"
            >
              ✕
            </button>
            <div className="pr-7">
              <h3 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                {callPermModal.missingMic ? 'Microphone Permission Required' : 'Camera Permission Needed'}
              </h3>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-1">
                {callPermModal.missingMic
                  ? 'Please turn ON Microphone access so the other person can hear you clearly on this call.'
                  : 'Camera is blocked on this device. Allow Camera for video call or switch to Voice Only.'}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-[#3B4A54] dark:text-[#D1D7DB] space-y-1">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Kaise On Karein (How to enable):
              </p>
              <p>1. Browser bar me upar 🔒 Lock / Settings icon dabayein.</p>
              <p>2. <strong>Permissions</strong> khol kar Microphone &amp; Camera ko <strong>Allow</strong> karein.</p>
              <p>3. Niche <strong>Allow &amp; Retry Call</strong> dabayein.</p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  const target = callPermModal;
                  setCallPermModal(null);
                  if (target.isIncoming) {
                    await handleAcceptIncomingCall(target.callType === 'audio');
                  } else {
                    await handleStartCallForConv(target.convId, target.callType);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-[#00A884] hover:bg-[#029070] text-white text-sm font-semibold"
              >
                Allow &amp; Retry Call
              </button>

              {!callPermModal.missingMic && callPermModal.callType === 'video' && (
                <button
                  type="button"
                  onClick={async () => {
                    const target = callPermModal;
                    setCallPermModal(null);
                    if (target.isIncoming) {
                      await handleAcceptIncomingCall(true, true);
                    } else {
                      await handleStartCallForConv(target.convId, 'audio', undefined, true);
                    }
                  }}
                  className="w-full py-2 rounded-xl bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold"
                >
                  Continue with Voice Only
                </button>
              )}

              {callPermModal.isIncoming && callPermModal.missingMic && (
                <button
                  type="button"
                  onClick={async () => {
                    setCallPermModal(null);
                    await handleAcceptIncomingCall(true, true);
                  }}
                  className="w-full py-2 rounded-xl bg-[#ECF1F4] dark:bg-[#2A3942] border border-[#D4DDE4] dark:border-white/10 text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold"
                >
                  Answer Listen-Only (No Mic)
                </button>
              )}

              <button
                type="button"
                onClick={() => setCallPermModal(null)}
                className="w-full py-2 rounded-xl border border-[#D4DDE4] dark:border-white/10 text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-white/5 hover:text-[#111B21] dark:hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {callState && (
        <CallOverlay
          callState={callState}
          currentUserId={currentUser.id}
          localStream={localStream}
          remoteStreams={remoteStreams}
          peerMediaStates={peerMediaStates}
          audioMuted={audioMuted}
          videoOff={videoOff}
          screenSharing={screenSharing}
          onHold={onHold}
          speakerMode={speakerMode}
          audioDevices={audioDevices}
          selectedSinkId={selectedSinkId}
          callQuality={callQuality}
          callQualityLabel={callQualityLabel}
          durationSec={callDurationSec}
          minimized={callMinimized}
          mediaWarning={mediaWarning}
          isRecording={isCallRecording}
          recordingSec={recordingSec}
          reactions={callReactions}
          messages={messagesByConv[callState.conversationId] || []}
          onAccept={handleAcceptIncomingCall}
          onReject={handleRejectIncomingCall}
          onEnd={handleEndCall}
          onToggleMute={handleToggleMute}
          onToggleVideo={handleToggleVideo}
          onToggleScreenShare={handleToggleScreenShare}
          onToggleHold={handleToggleHold}
          onToggleSpeaker={handleToggleSpeaker}
          onSelectSinkId={(id) => {
            setSelectedSinkId(id);
            showToast('Audio output updated');
          }}
          onSwitchCamera={handleSwitchCamera}
          onToggleMinimize={() => setCallMinimized((m) => !m)}
          onToggleRecording={handleToggleRecording}
          onSendReaction={handleSendCallReaction}
          onSendQuickMessage={handleSendQuickInCallMessage}
          onOpenPermissionGuide={() => setShowPermissionsSetup(true)}
        />
      )}

      {toast && (
        <div className="fixed toast-safe-bottom left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-xl bg-[#111B21] dark:bg-[#2A3942] text-white text-xs sm:text-sm font-medium shadow-xl border border-white/15 text-center">
          {toast}
        </div>
      )}
    </div>
    {calcVaultOverlay}
    </>
  );
}
