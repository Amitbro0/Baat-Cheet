export interface UserPermissionSnapshot {
  notifications: 'granted' | 'denied' | 'default' | 'unsupported';
  microphone: 'granted' | 'denied' | 'prompt' | 'unknown';
  camera: 'granted' | 'denied' | 'prompt' | 'unknown';
  pushSubscribed: boolean;
  updatedAt: number;
}

export interface UserProfile {
  id: string;
  handle: string;
  code: string;
  name: string;
  about: string;
  avatarUrl?: string;
  avatarColor: string;
  online: boolean;
  lastSeen: number;
  suspended?: boolean;
  hiddenFromDirectory?: boolean;
  blockedUserIds?: string[];
  hiddenContactIds?: string[];
  hiddenConvIds?: string[];
  permissions?: UserPermissionSnapshot;
  forcePermissionPromptAt?: number;
}

export interface Conversation {
  id: string;
  type: 'dm' | 'group' | 'self';
  name?: string;
  groupCode?: string;
  adminId?: string;
  memberIds: string[];
  pinnedMessageId?: string;
  pinnedBy?: Record<string, boolean>;
  mutedBy?: Record<string, boolean>;
  clearedAt?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export type MessageKind =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'file'
  | 'poll'
  | 'location'
  | 'contact'
  | 'call';

export interface ReplyPreview {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: MessageKind;
}

export interface CallMeta {
  callId: string;
  callType: 'audio' | 'video';
  status: 'completed' | 'missed' | 'declined' | 'cancelled';
  durationSec?: number;
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface PollData {
  question: string;
  allowMultiple: boolean;
  options: PollOption[];
}

export interface LocationData {
  lat: number;
  lng: number;
  label?: string;
  address?: string;
}

export interface SharedContactData {
  userId?: string;
  name: string;
  handle: string;
  code: string;
  about?: string;
  avatarColor?: string;
  avatarUrl?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  kind: MessageKind;
  text?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  audioDuration?: number;
  viewOnce?: boolean;
  viewedOnceBy?: string[];
  scratch?: boolean;
  scratchedBy?: string[];
  whisper?: boolean;
  expiresAt?: number;
  poll?: PollData;
  location?: LocationData;
  contact?: SharedContactData;
  replyTo?: ReplyPreview;
  reactions?: Record<string, string[]>;
  callMeta?: CallMeta;
  edited?: boolean;
  editedAt?: number;
  forwarded?: boolean;
  deleted?: boolean;
  deletedFor?: string[];
  starredBy?: string[];
  deliveredTo: string[];
  readBy: string[];
  createdAt: number;
}

export interface CallRecord {
  id: string;
  conversationId: string;
  callerId: string;
  calleeIds: string[];
  callType: 'audio' | 'video';
  status: 'ringing' | 'active' | 'completed' | 'missed' | 'declined' | 'cancelled';
  startedAt: number;
  answeredAt?: number;
  endedAt?: number;
  durationSec?: number;
}

export interface StatusPost {
  id: string;
  userId: string;
  kind: 'text' | 'image';
  text?: string;
  bgColor?: string;
  mediaUrl?: string;
  caption?: string;
  viewedBy: string[];
  createdAt: number;
  expiresAt: number;
}

export interface DeviceSession {
  id: string;
  deviceName: string;
  online: boolean;
  loginAt: number;
  lastActiveAt: number;
}

export interface PeerMediaState {
  audioMuted: boolean;
  videoOff: boolean;
  screenSharing?: boolean;
  onHold?: boolean;
}

export type ChatThemeId = 'default' | 'love' | 'romantic' | 'angry' | 'ocean' | 'midnight';
