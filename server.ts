import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import type {
  UserProfile,
  Conversation,
  ChatMessage,
  CallRecord,
  StatusPost,
} from './src/types.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'baatcheet-store.json');

interface StoreData {
  users: Record<string, UserProfile>;
  conversations: Record<string, Conversation>;
  messages: Record<string, ChatMessage[]>;
  calls: CallRecord[];
  statuses: StatusPost[];
}

const AVATAR_COLORS = [
  '#00A884',
  '#027EB5',
  '#7C3AED',
  '#D97706',
  '#DC2626',
  '#0F766E',
  '#2563EB',
  '#BE185D',
];

function generateShortCode(prefix: string): string {
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}-${num}`;
}

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').replace(/\s+/g, '').slice(0, 30);
}

function formatDisplayCode(handle: string): string {
  if (/^\+?\d{7,15}$/.test(handle)) return handle;
  return `@${handle}`;
}

function getDmConversationId(idA: string, idB: string): string {
  if (idA === idB) return `self:${idA}`;
  const [first, second] = [idA, idB].sort();
  return `dm:${first}:${second}`;
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      for (const user of Object.values(parsed.users || {})) {
        user.online = false;
        if (!user.handle) {
          user.handle = normalizeHandle(user.name) || user.code;
        }
      }
      const now = Date.now();
      return {
        users: parsed.users || {},
        conversations: parsed.conversations || {},
        messages: parsed.messages || {},
        calls: parsed.calls || [],
        statuses: (parsed.statuses || []).filter((s) => s.expiresAt > now),
      };
    }
  } catch (err) {
    console.error('Failed to read store, initializing clean store:', err);
  }
  return {
    users: {},
    conversations: {},
    messages: {},
    calls: [],
    statuses: [],
  };
}

const store: StoreData = loadStore();
const activeCalls = new Map<string, CallRecord>();
const userSockets = new Map<string, Set<WebSocket>>();

let saveTimer: NodeJS.Timeout | null = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(store), 'utf-8');
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }, 400);
}

function sendToUser(userId: string, event: string, payload: unknown) {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const serialized = JSON.stringify({ event, payload });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastAll(event: string, payload: unknown, excludeUserId?: string) {
  const serialized = JSON.stringify({ event, payload });
  for (const [uid, sockets] of userSockets.entries()) {
    if (excludeUserId && uid === excludeUserId) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}

function isUserOnline(userId: string): boolean {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return false;
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}

function getUserConversations(userId: string): Conversation[] {
  const user = store.users[userId];
  const hiddenConvs = new Set(user?.hiddenConvIds || []);
  return Object.values(store.conversations)
    .filter((c) => c.memberIds.includes(userId) && !hiddenConvs.has(c.id))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

function getMessagesForUser(userId: string): Record<string, ChatMessage[]> {
  const result: Record<string, ChatMessage[]> = {};
  for (const conv of getUserConversations(userId)) {
    const clearedAt = conv.clearedAt?.[userId] || 0;
    result[conv.id] = (store.messages[conv.id] || []).filter(
      (m) => m.createdAt > clearedAt && !(m.deletedFor || []).includes(userId)
    );
  }
  return result;
}

function getCallsForUser(userId: string): CallRecord[] {
  return store.calls
    .filter((c) => c.callerId === userId || c.calleeIds.includes(userId))
    .slice(-100)
    .reverse();
}

function getActiveStatuses(): StatusPost[] {
  const now = Date.now();
  store.statuses = store.statuses.filter((s) => s.expiresAt > now);
  return store.statuses;
}

function ensureUniqueCode(prefix: string, existingCodes: Set<string>): string {
  for (let i = 0; i < 30; i++) {
    const code = generateShortCode(prefix);
    if (!existingCodes.has(code)) return code;
  }
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function ensureUniqueHandle(baseRaw: string, excludeUserId?: string): string {
  const base = normalizeHandle(baseRaw).toLowerCase() || `user${crypto.randomInt(100, 999)}`;
  const taken = new Set(
    Object.values(store.users)
      .filter((u) => u.id !== excludeUserId)
      .map((u) => u.handle.toLowerCase())
  );
  if (!taken.has(base)) return base;
  for (let i = 0; i < 30; i++) {
    const candidate = `${base}${crypto.randomInt(10, 999)}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}_${crypto.randomBytes(2).toString('hex')}`;
}

function findUserByHandleOrCode(queryRaw: string): UserProfile | undefined {
  const cleaned = normalizeHandle(queryRaw).toLowerCase();
  const rawUpper = queryRaw.trim().toUpperCase();
  return Object.values(store.users).find(
    (u) =>
      u.handle.toLowerCase() === cleaned ||
      u.code.toUpperCase() === rawUpper ||
      u.code.replace(/^@/, '').toLowerCase() === cleaned
  );
}

function appendCallLogMessage(call: CallRecord) {
  const conv = store.conversations[call.conversationId];
  if (!conv) return;
  const caller = store.users[call.callerId];
  const msgId = `callmsg_${call.id}`;
  const list = store.messages[conv.id] || [];
  if (list.some((m) => m.id === msgId)) return;

  const statusMap: Record<CallRecord['status'], 'completed' | 'missed' | 'declined' | 'cancelled'> = {
    ringing: 'missed',
    active: 'completed',
    completed: 'completed',
    missed: 'missed',
    declined: 'declined',
    cancelled: 'cancelled',
  };

  const msg: ChatMessage = {
    id: msgId,
    conversationId: conv.id,
    senderId: call.callerId,
    senderName: caller?.name || 'User',
    kind: 'call',
    callMeta: {
      callId: call.id,
      callType: call.callType,
      status: statusMap[call.status],
      durationSec: call.durationSec,
    },
    deliveredTo: [...conv.memberIds],
    readBy: [call.callerId],
    createdAt: call.endedAt || Date.now(),
  };

  list.push(msg);
  if (list.length > 500) list.splice(0, list.length - 500);
  store.messages[conv.id] = list;
  conv.updatedAt = msg.createdAt;

  store.calls.push(call);
  if (store.calls.length > 500) store.calls.splice(0, store.calls.length - 500);
  scheduleSave();

  for (const memberId of conv.memberIds) {
    sendToUser(memberId, 'msg:new', { message: msg });
    sendToUser(memberId, 'call:logged', { call });
  }
}

function isBlockedBetween(userA: string, userB: string): boolean {
  const a = store.users[userA];
  const b = store.users[userB];
  return Boolean(a?.blockedUserIds?.includes(userB) || b?.blockedUserIds?.includes(userA));
}

function permanentlyDeleteUser(targetUserId: string) {
  if (!store.users[targetUserId]) return;
  delete store.users[targetUserId];

  // Disconnect any sockets for that user
  const sockets = userSockets.get(targetUserId);
  if (sockets) {
    for (const s of sockets) {
      try {
        s.send(JSON.stringify({ event: 'account:deleted', payload: { userId: targetUserId } }));
        s.close();
      } catch {
        // Ignore
      }
    }
    userSockets.delete(targetUserId);
  }

  // Clean up conversations involving the deleted user
  for (const [convId, conv] of Object.entries(store.conversations)) {
    if (!conv.memberIds.includes(targetUserId)) continue;
    if (conv.type === 'self' || conv.type === 'dm') {
      delete store.conversations[convId];
      delete store.messages[convId];
    } else if (conv.type === 'group') {
      conv.memberIds = conv.memberIds.filter((id) => id !== targetUserId);
      if (conv.adminId === targetUserId) {
        conv.adminId = conv.memberIds[0];
      }
      if (conv.memberIds.length === 0) {
        delete store.conversations[convId];
        delete store.messages[convId];
      } else {
        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'conv:updated', { conversation: conv });
        }
      }
    }
  }

  store.statuses = store.statuses.filter((s) => s.userId !== targetUserId);
  scheduleSave();
  broadcastAll('user:deleted', { userId: targetUserId });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, usersCount: Object.keys(store.users).length });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 12 * 1024 * 1024,
  });

  wss.on('connection', (ws: WebSocket) => {
    let currentUserId: string | null = null;

    ws.on('message', (rawData) => {
      let parsed: { event: string; payload?: Record<string, unknown> };
      try {
        parsed = JSON.parse(rawData.toString());
      } catch {
        return;
      }
      const { event, payload = {} } = parsed;

      if (event === 'auth:register') {
        const requestedId = typeof payload.userId === 'string' && payload.userId.trim()
          ? payload.userId.trim()
          : crypto.randomUUID();
        const name = typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim().slice(0, 40)
          : 'Guest';
        const about = typeof payload.about === 'string' && payload.about.trim()
          ? payload.about.trim().slice(0, 120)
          : 'Hey there! I am using BaatCheet.';
        const avatarUrl = typeof payload.avatarUrl === 'string' ? payload.avatarUrl : undefined;
        const avatarColor = typeof payload.avatarColor === 'string'
          ? payload.avatarColor
          : AVATAR_COLORS[Math.abs(requestedId.charCodeAt(0)) % AVATAR_COLORS.length];

        const existingUser = store.users[requestedId];
        const rawHandle = typeof payload.handle === 'string' ? normalizeHandle(payload.handle) : '';

        // If user explicitly provided a handle, validate uniqueness across OTHER users
        if (rawHandle) {
          const collision = Object.values(store.users).find(
            (u) => u.id !== requestedId && u.handle.toLowerCase() === rawHandle.toLowerCase()
          );
          if (collision) {
            ws.send(
              JSON.stringify({
                event: 'auth:error',
                payload: {
                  message: `Username or number "${formatDisplayCode(rawHandle)}" is already taken. Try another one.`,
                },
              })
            );
            return;
          }
        }

        const resolvedHandle = rawHandle
          ? rawHandle
          : existingUser?.handle || ensureUniqueHandle(name, requestedId);
        const resolvedCode = formatDisplayCode(resolvedHandle);

        const user: UserProfile = existingUser
          ? {
              ...existingUser,
              name,
              handle: resolvedHandle,
              code: resolvedCode,
              about: payload.about !== undefined ? about : existingUser.about,
              avatarUrl: payload.avatarUrl !== undefined ? avatarUrl : existingUser.avatarUrl,
              avatarColor: payload.avatarColor !== undefined ? avatarColor : existingUser.avatarColor,
              online: true,
              lastSeen: Date.now(),
            }
          : {
              id: requestedId,
              handle: resolvedHandle,
              code: resolvedCode,
              name,
              about,
              avatarUrl,
              avatarColor,
              online: true,
              lastSeen: Date.now(),
              blockedUserIds: [],
              hiddenContactIds: [],
              hiddenConvIds: [],
            };

        store.users[user.id] = user;
        currentUserId = user.id;

        if (!userSockets.has(user.id)) {
          userSockets.set(user.id, new Set());
        }
        userSockets.get(user.id)!.add(ws);

        const selfId = `self:${user.id}`;
        if (!store.conversations[selfId]) {
          store.conversations[selfId] = {
            id: selfId,
            type: 'self',
            name: 'Saved Messages',
            memberIds: [user.id],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          store.messages[selfId] = [];
        }

        for (const conv of getUserConversations(user.id)) {
          const msgs = store.messages[conv.id] || [];
          let updated = false;
          for (const m of msgs) {
            if (!m.deliveredTo.includes(user.id)) {
              m.deliveredTo.push(user.id);
              updated = true;
              sendToUser(m.senderId, 'msg:status', {
                conversationId: conv.id,
                messageIds: [m.id],
                deliveredBy: user.id,
              });
            }
          }
          if (updated) scheduleSave();
        }

        scheduleSave();

        ws.send(
          JSON.stringify({
            event: 'auth:ready',
            payload: {
              user,
              users: Object.values(store.users),
              conversations: getUserConversations(user.id),
              messagesByConv: getMessagesForUser(user.id),
              calls: getCallsForUser(user.id),
              statuses: getActiveStatuses(),
            },
          })
        );

        broadcastAll('user:updated', { user }, user.id);
        return;
      }

      if (!currentUserId) return;
      const me = store.users[currentUserId];
      if (!me) return;

      if (event === 'profile:update') {
        if (typeof payload.handle === 'string') {
          const nextHandle = normalizeHandle(payload.handle);
          if (nextHandle.length >= 3) {
            const collision = Object.values(store.users).find(
              (u) => u.id !== currentUserId && u.handle.toLowerCase() === nextHandle.toLowerCase()
            );
            if (collision) {
              sendToUser(currentUserId, 'profile:error', {
                message: `"${formatDisplayCode(nextHandle)}" is already in use.`,
              });
              return;
            }
            me.handle = nextHandle;
            me.code = formatDisplayCode(nextHandle);
          }
        }
        if (typeof payload.name === 'string' && payload.name.trim()) {
          me.name = payload.name.trim().slice(0, 40);
        }
        if (typeof payload.about === 'string') {
          me.about = payload.about.trim().slice(0, 120) || 'Hey there! I am using BaatCheet.';
        }
        if (payload.avatarUrl !== undefined) {
          me.avatarUrl = typeof payload.avatarUrl === 'string' && payload.avatarUrl ? payload.avatarUrl : undefined;
        }
        if (typeof payload.avatarColor === 'string') {
          me.avatarColor = payload.avatarColor;
        }
        scheduleSave();
        broadcastAll('user:updated', { user: me });
        sendToUser(currentUserId, 'profile:saved', { user: me });
        return;
      }

      if (event === 'account:delete') {
        const uid = currentUserId;
        currentUserId = null;
        permanentlyDeleteUser(uid);
        return;
      }

      if (event === 'contact:remove') {
        const targetUserId = String(payload.targetUserId || '');
        const mode = String(payload.mode || 'hide'); // 'hide' | 'block' | 'delete-extra'
        if (!targetUserId || targetUserId === currentUserId) return;
        const target = store.users[targetUserId];
        if (!target) return;

        if (mode === 'delete-extra') {
          if (isUserOnline(targetUserId)) {
            sendToUser(currentUserId, 'action:error', {
              message: `${target.name} is currently online. You can remove them from your list or block them instead.`,
            });
            return;
          }
          permanentlyDeleteUser(targetUserId);
          return;
        }

        me.hiddenContactIds = Array.from(new Set([...(me.hiddenContactIds || []), targetUserId]));
        const dmId = getDmConversationId(currentUserId, targetUserId);
        me.hiddenConvIds = Array.from(new Set([...(me.hiddenConvIds || []), dmId]));
        const dmConv = store.conversations[dmId];
        if (dmConv) {
          dmConv.clearedAt = dmConv.clearedAt || {};
          dmConv.clearedAt[currentUserId] = Date.now();
        }

        if (mode === 'block') {
          me.blockedUserIds = Array.from(new Set([...(me.blockedUserIds || []), targetUserId]));
        }

        scheduleSave();
        sendToUser(currentUserId, 'user:updated', { user: me });
        sendToUser(currentUserId, 'conv:removed', { conversationId: dmId });
        return;
      }

      if (event === 'user:toggle-block') {
        const targetUserId = String(payload.targetUserId || '');
        if (!targetUserId || targetUserId === currentUserId || !store.users[targetUserId]) return;
        const currentBlocked = new Set(me.blockedUserIds || []);
        if (currentBlocked.has(targetUserId)) {
          currentBlocked.delete(targetUserId);
        } else {
          currentBlocked.add(targetUserId);
        }
        me.blockedUserIds = Array.from(currentBlocked);
        scheduleSave();
        sendToUser(currentUserId, 'user:updated', { user: me });
        return;
      }

      if (event === 'conv:open-dm') {
        const targetUserId = String(payload.targetUserId || '');
        if (!store.users[targetUserId]) return;

        // Unhide if user explicitly opens a DM with them
        me.hiddenContactIds = (me.hiddenContactIds || []).filter((id) => id !== targetUserId);
        const convId = getDmConversationId(currentUserId, targetUserId);
        me.hiddenConvIds = (me.hiddenConvIds || []).filter((id) => id !== convId);

        let conv = store.conversations[convId];
        if (!conv) {
          conv = {
            id: convId,
            type: targetUserId === currentUserId ? 'self' : 'dm',
            name: targetUserId === currentUserId ? 'Saved Messages' : undefined,
            memberIds: targetUserId === currentUserId ? [currentUserId] : [currentUserId, targetUserId],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          store.conversations[convId] = conv;
          store.messages[convId] = [];
        }
        scheduleSave();
        sendToUser(currentUserId, 'user:updated', { user: me });

        for (const memberId of conv.memberIds) {
          const member = store.users[memberId];
          if (memberId !== currentUserId && member?.hiddenConvIds?.includes(convId)) continue;
          const clearedAt = conv.clearedAt?.[memberId] || 0;
          const visibleMsgs = (store.messages[conv.id] || []).filter(
            (m) => m.createdAt > clearedAt && !(m.deletedFor || []).includes(memberId)
          );
          sendToUser(memberId, 'conv:created', {
            conversation: conv,
            messages: visibleMsgs,
          });
        }
        return;
      }

      if (event === 'conv:create-group') {
        const name = typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim().slice(0, 50)
          : 'New Group';
        const rawMembers = Array.isArray(payload.memberIds) ? payload.memberIds.map(String) : [];
        const memberSet = new Set<string>([currentUserId, ...rawMembers.filter((id) => Boolean(store.users[id]))]);
        const existingGroupCodes = new Set(
          Object.values(store.conversations)
            .map((c) => c.groupCode)
            .filter((x): x is string => Boolean(x))
        );

        const conv: Conversation = {
          id: `grp:${crypto.randomUUID()}`,
          type: 'group',
          name,
          groupCode: ensureUniqueCode('GRP', existingGroupCodes),
          adminId: currentUserId,
          memberIds: Array.from(memberSet),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        store.conversations[conv.id] = conv;
        store.messages[conv.id] = [];
        scheduleSave();

        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'conv:created', {
            conversation: conv,
            messages: [],
          });
        }
        return;
      }

      if (event === 'conv:join-by-code') {
        const rawCode = String(payload.code || '').trim();
        if (!rawCode) return;

        const targetUser = findUserByHandleOrCode(rawCode);
        if (targetUser) {
          me.hiddenContactIds = (me.hiddenContactIds || []).filter((id) => id !== targetUser.id);
          const convId = getDmConversationId(currentUserId, targetUser.id);
          me.hiddenConvIds = (me.hiddenConvIds || []).filter((id) => id !== convId);

          let conv = store.conversations[convId];
          if (!conv) {
            conv = {
              id: convId,
              type: targetUser.id === currentUserId ? 'self' : 'dm',
              name: targetUser.id === currentUserId ? 'Saved Messages' : undefined,
              memberIds: targetUser.id === currentUserId ? [currentUserId] : [currentUserId, targetUser.id],
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            store.conversations[convId] = conv;
            store.messages[convId] = [];
          }
          scheduleSave();
          sendToUser(currentUserId, 'user:updated', { user: me });

          for (const memberId of conv.memberIds) {
            const clearedAt = conv.clearedAt?.[memberId] || 0;
            const visibleMsgs = (store.messages[conv.id] || []).filter(
              (m) => m.createdAt > clearedAt && !(m.deletedFor || []).includes(memberId)
            );
            sendToUser(memberId, 'conv:created', {
              conversation: conv,
              messages: visibleMsgs,
            });
          }
          sendToUser(currentUserId, 'conv:join-result', { ok: true, conversationId: conv.id });
          return;
        }

        const group = Object.values(store.conversations).find(
          (c) => c.type === 'group' && c.groupCode?.toUpperCase() === rawCode.toUpperCase()
        );
        if (group) {
          me.hiddenConvIds = (me.hiddenConvIds || []).filter((id) => id !== group.id);
          if (!group.memberIds.includes(currentUserId)) {
            group.memberIds.push(currentUserId);
            group.updatedAt = Date.now();
          }
          scheduleSave();
          sendToUser(currentUserId, 'user:updated', { user: me });
          sendToUser(currentUserId, 'conv:created', {
            conversation: group,
            messages: store.messages[group.id] || [],
          });
          for (const memberId of group.memberIds) {
            if (memberId !== currentUserId) {
              sendToUser(memberId, 'conv:updated', { conversation: group });
            }
          }
          sendToUser(currentUserId, 'conv:join-result', { ok: true, conversationId: group.id });
          return;
        }

        sendToUser(currentUserId, 'conv:join-result', {
          ok: false,
          error: 'No user or group found with that username, mobile number, or code.',
        });
        return;
      }

      if (event === 'conv:remove-member') {
        const conversationId = String(payload.conversationId || '');
        const targetUserId = String(payload.targetUserId || '');
        const conv = store.conversations[conversationId];
        if (!conv || conv.type !== 'group') return;
        const isSelfLeaving = targetUserId === currentUserId;
        const isAdmin = !conv.adminId || conv.adminId === currentUserId;
        if (!isSelfLeaving && !isAdmin) return;

        conv.memberIds = conv.memberIds.filter((id) => id !== targetUserId);
        if (conv.adminId === targetUserId) {
          conv.adminId = conv.memberIds[0];
        }
        sendToUser(targetUserId, 'conv:removed', { conversationId });

        if (conv.memberIds.length === 0) {
          delete store.conversations[conversationId];
          delete store.messages[conversationId];
        } else {
          for (const memberId of conv.memberIds) {
            sendToUser(memberId, 'conv:updated', { conversation: conv });
          }
        }
        scheduleSave();
        return;
      }

      if (event === 'conv:delete') {
        const conversationId = String(payload.conversationId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId) || conv.type === 'self') return;

        me.hiddenConvIds = Array.from(new Set([...(me.hiddenConvIds || []), conversationId]));
        conv.clearedAt = conv.clearedAt || {};
        conv.clearedAt[currentUserId] = Date.now();
        scheduleSave();
        sendToUser(currentUserId, 'user:updated', { user: me });
        sendToUser(currentUserId, 'conv:removed', { conversationId });
        return;
      }

      if (event === 'conv:toggle-pin-chat') {
        const conversationId = String(payload.conversationId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;
        conv.pinnedBy = conv.pinnedBy || {};
        conv.pinnedBy[currentUserId] = !conv.pinnedBy[currentUserId];
        scheduleSave();
        sendToUser(currentUserId, 'conv:updated', { conversation: conv });
        return;
      }

      if (event === 'conv:toggle-mute') {
        const conversationId = String(payload.conversationId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;
        conv.mutedBy = conv.mutedBy || {};
        conv.mutedBy[currentUserId] = !conv.mutedBy[currentUserId];
        scheduleSave();
        sendToUser(currentUserId, 'conv:updated', { conversation: conv });
        return;
      }

      if (event === 'conv:clear') {
        const conversationId = String(payload.conversationId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;
        conv.clearedAt = conv.clearedAt || {};
        conv.clearedAt[currentUserId] = Date.now();
        scheduleSave();
        sendToUser(currentUserId, 'conv:cleared', { conversationId });
        return;
      }

      if (event === 'conv:pin-message') {
        const conversationId = String(payload.conversationId || '');
        const messageId = payload.messageId ? String(payload.messageId) : undefined;
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;
        conv.pinnedMessageId = conv.pinnedMessageId === messageId ? undefined : messageId;
        scheduleSave();
        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'conv:updated', { conversation: conv });
        }
        return;
      }

      if (event === 'msg:send') {
        const conversationId = String(payload.conversationId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        if (conv.type === 'dm') {
          const otherId = conv.memberIds.find((id) => id !== currentUserId);
          if (otherId && isBlockedBetween(currentUserId, otherId)) {
            sendToUser(currentUserId, 'msg:rejected', {
              id: payload.id,
              reason: 'Messaging is unavailable because this contact is blocked.',
            });
            return;
          }
        }

        const msgId = typeof payload.id === 'string' && payload.id ? payload.id : crypto.randomUUID();
        const existingList = store.messages[conversationId] || [];
        if (existingList.some((m) => m.id === msgId)) return;

        const allowedKinds = ['text', 'image', 'video', 'audio', 'file', 'poll', 'location', 'contact'];
        const kind = (allowedKinds.includes(String(payload.kind))
          ? payload.kind
          : 'text') as ChatMessage['kind'];

        const deliveredTo = conv.memberIds.filter((uid) => uid === currentUserId || isUserOnline(uid));
        const readBy = [currentUserId];

        const msg: ChatMessage = {
          id: msgId,
          conversationId,
          senderId: currentUserId,
          senderName: me.name,
          kind,
          text: typeof payload.text === 'string' ? payload.text : undefined,
          mediaUrl: typeof payload.mediaUrl === 'string' ? payload.mediaUrl : undefined,
          fileName: typeof payload.fileName === 'string' ? payload.fileName : undefined,
          fileSize: typeof payload.fileSize === 'number' ? payload.fileSize : undefined,
          audioDuration: typeof payload.audioDuration === 'number' ? payload.audioDuration : undefined,
          viewOnce: Boolean(payload.viewOnce) && (kind === 'image' || kind === 'video'),
          viewedOnceBy: [],
          poll: payload.poll as ChatMessage['poll'],
          location: payload.location as ChatMessage['location'],
          contact: payload.contact as ChatMessage['contact'],
          replyTo: payload.replyTo as ChatMessage['replyTo'],
          forwarded: Boolean(payload.forwarded),
          reactions: {},
          deletedFor: [],
          starredBy: [],
          deliveredTo,
          readBy,
          createdAt: Date.now(),
        };

        existingList.push(msg);
        if (existingList.length > 500) existingList.splice(0, existingList.length - 500);
        store.messages[conversationId] = existingList;
        conv.updatedAt = msg.createdAt;

        // Unhide conversation for recipients on new non-blocked message
        for (const memberId of conv.memberIds) {
          const member = store.users[memberId];
          if (member && member.hiddenConvIds?.includes(conversationId)) {
            member.hiddenConvIds = member.hiddenConvIds.filter((id) => id !== conversationId);
            sendToUser(memberId, 'conv:created', {
              conversation: conv,
              messages: [msg],
            });
          } else {
            sendToUser(memberId, 'msg:new', { message: msg });
          }
        }
        scheduleSave();
        return;
      }

      if (event === 'msg:edit') {
        const conversationId = String(payload.conversationId || '');
        const messageId = String(payload.messageId || '');
        const newText = typeof payload.text === 'string' ? payload.text.trim() : '';
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId) || !newText) return;

        const msg = (store.messages[conversationId] || []).find((m) => m.id === messageId);
        if (!msg || msg.senderId !== currentUserId || msg.deleted || msg.kind !== 'text') return;

        msg.text = newText;
        msg.edited = true;
        msg.editedAt = Date.now();
        scheduleSave();

        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'msg:updated', { message: msg });
        }
        return;
      }

      if (event === 'msg:view-once') {
        const conversationId = String(payload.conversationId || '');
        const messageId = String(payload.messageId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        const msg = (store.messages[conversationId] || []).find((m) => m.id === messageId);
        if (!msg || !msg.viewOnce || msg.deleted) return;

        // Only recipients (or self in Saved Messages) consume View Once media
        if (msg.senderId === currentUserId && conv.type !== 'self') return;

        msg.viewedOnceBy = msg.viewedOnceBy || [];
        if (!msg.viewedOnceBy.includes(currentUserId)) {
          msg.viewedOnceBy.push(currentUserId);
        }

        const expectedViewers =
          conv.type === 'self'
            ? [currentUserId]
            : conv.memberIds.filter((id) => id !== msg.senderId);
        if (expectedViewers.length > 0 && expectedViewers.every((id) => msg.viewedOnceBy!.includes(id))) {
          msg.mediaUrl = undefined;
        }

        scheduleSave();
        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'msg:updated', { message: msg });
        }
        return;
      }

      if (event === 'msg:vote-poll') {
        const conversationId = String(payload.conversationId || '');
        const messageId = String(payload.messageId || '');
        const optionId = String(payload.optionId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        const msg = (store.messages[conversationId] || []).find((m) => m.id === messageId);
        if (!msg || msg.kind !== 'poll' || !msg.poll || msg.deleted) return;

        const targetOpt = msg.poll.options.find((o) => o.id === optionId);
        if (!targetOpt) return;

        const alreadyVoted = targetOpt.voterIds.includes(currentUserId);
        if (!msg.poll.allowMultiple) {
          for (const opt of msg.poll.options) {
            opt.voterIds = opt.voterIds.filter((id) => id !== currentUserId);
          }
          if (!alreadyVoted) {
            targetOpt.voterIds.push(currentUserId);
          }
        } else {
          if (alreadyVoted) {
            targetOpt.voterIds = targetOpt.voterIds.filter((id) => id !== currentUserId);
          } else {
            targetOpt.voterIds.push(currentUserId);
          }
        }

        scheduleSave();
        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'msg:updated', { message: msg });
        }
        return;
      }

      if (event === 'msg:star') {
        const conversationId = String(payload.conversationId || '');
        const messageId = String(payload.messageId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        const msg = (store.messages[conversationId] || []).find((m) => m.id === messageId);
        if (!msg || msg.deleted) return;

        const starred = new Set(msg.starredBy || []);
        if (starred.has(currentUserId)) {
          starred.delete(currentUserId);
        } else {
          starred.add(currentUserId);
        }
        msg.starredBy = Array.from(starred);
        scheduleSave();
        sendToUser(currentUserId, 'msg:updated', { message: msg });
        return;
      }

      if (event === 'msg:read') {
        const conversationId = String(payload.conversationId || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        const messageIds = Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : [];
        const idSet = new Set(messageIds);
        const list = store.messages[conversationId] || [];
        const updatedIds: string[] = [];

        for (const m of list) {
          if (idSet.size === 0 || idSet.has(m.id)) {
            if (!m.deliveredTo.includes(currentUserId)) m.deliveredTo.push(currentUserId);
            if (!m.readBy.includes(currentUserId)) {
              m.readBy.push(currentUserId);
              updatedIds.push(m.id);
            }
          }
        }

        if (updatedIds.length > 0) {
          scheduleSave();
          for (const memberId of conv.memberIds) {
            sendToUser(memberId, 'msg:status', {
              conversationId,
              messageIds: updatedIds,
              readBy: currentUserId,
            });
          }
        }
        return;
      }

      if (event === 'msg:react') {
        const conversationId = String(payload.conversationId || '');
        const messageId = String(payload.messageId || '');
        const emoji = String(payload.emoji || '');
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId) || !emoji) return;

        const msg = (store.messages[conversationId] || []).find((m) => m.id === messageId);
        if (!msg) return;

        if (!msg.reactions) msg.reactions = {};
        const usersForEmoji = new Set(msg.reactions[emoji] || []);
        if (usersForEmoji.has(currentUserId)) {
          usersForEmoji.delete(currentUserId);
        } else {
          for (const key of Object.keys(msg.reactions)) {
            msg.reactions[key] = (msg.reactions[key] || []).filter((id) => id !== currentUserId);
            if (msg.reactions[key].length === 0) delete msg.reactions[key];
          }
          usersForEmoji.add(currentUserId);
        }
        if (usersForEmoji.size > 0) {
          msg.reactions[emoji] = Array.from(usersForEmoji);
        } else {
          delete msg.reactions[emoji];
        }
        scheduleSave();

        for (const memberId of conv.memberIds) {
          sendToUser(memberId, 'msg:updated', { message: msg });
        }
        return;
      }

      if (event === 'msg:delete') {
        const conversationId = String(payload.conversationId || '');
        const messageIds = Array.isArray(payload.messageIds)
          ? payload.messageIds.map(String)
          : payload.messageId
          ? [String(payload.messageId)]
          : [];
        const scope = payload.scope === 'me' ? 'me' : 'everyone';
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId) || messageIds.length === 0) return;

        const list = store.messages[conversationId] || [];

        if (scope === 'me') {
          const deletedForMeIds: string[] = [];
          for (const msg of list) {
            if (!messageIds.includes(msg.id)) continue;
            msg.deletedFor = msg.deletedFor || [];
            if (!msg.deletedFor.includes(currentUserId)) {
              msg.deletedFor.push(currentUserId);
              deletedForMeIds.push(msg.id);
            }
          }
          if (deletedForMeIds.length > 0) {
            scheduleSave();
            sendToUser(currentUserId, 'msg:removed-for-me', {
              conversationId,
              messageIds: deletedForMeIds,
            });
          }
          return;
        }

        for (const msg of list) {
          if (!messageIds.includes(msg.id)) continue;
          if (msg.senderId !== currentUserId) continue;

          msg.deleted = true;
          msg.kind = 'text';
          msg.text = 'This message was deleted';
          msg.mediaUrl = undefined;
          msg.fileName = undefined;
          msg.fileSize = undefined;
          msg.replyTo = undefined;
          msg.reactions = {};

          if (conv.pinnedMessageId === msg.id) {
            conv.pinnedMessageId = undefined;
            for (const memberId of conv.memberIds) {
              sendToUser(memberId, 'conv:updated', { conversation: conv });
            }
          }

          for (const memberId of conv.memberIds) {
            sendToUser(memberId, 'msg:updated', { message: msg });
          }
        }
        scheduleSave();
        return;
      }

      if (event === 'typing:state') {
        const conversationId = String(payload.conversationId || '');
        const isTyping = Boolean(payload.isTyping);
        const mode = payload.mode === 'recording' ? 'recording' : 'typing';
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        for (const memberId of conv.memberIds) {
          if (memberId !== currentUserId) {
            sendToUser(memberId, 'typing:update', {
              conversationId,
              userId: currentUserId,
              userName: me.name,
              isTyping,
              mode,
            });
          }
        }
        return;
      }

      // === Status / Stories ===
      if (event === 'status:create') {
        const kind = payload.kind === 'image' ? 'image' : 'text';
        const now = Date.now();
        const post: StatusPost = {
          id: crypto.randomUUID(),
          userId: currentUserId,
          kind,
          text: typeof payload.text === 'string' ? payload.text.slice(0, 280) : undefined,
          bgColor: typeof payload.bgColor === 'string' ? payload.bgColor : '#008069',
          mediaUrl: typeof payload.mediaUrl === 'string' ? payload.mediaUrl : undefined,
          caption: typeof payload.caption === 'string' ? payload.caption.slice(0, 140) : undefined,
          viewedBy: [currentUserId],
          createdAt: now,
          expiresAt: now + 24 * 60 * 60 * 1000,
        };
        store.statuses.push(post);
        scheduleSave();
        broadcastAll('status:created', { status: post });
        return;
      }

      if (event === 'status:view') {
        const statusId = String(payload.statusId || '');
        const post = store.statuses.find((s) => s.id === statusId);
        if (!post) return;
        if (!post.viewedBy.includes(currentUserId)) {
          post.viewedBy.push(currentUserId);
          scheduleSave();
          broadcastAll('status:updated', { status: post });
        }
        return;
      }

      if (event === 'status:delete') {
        const statusId = String(payload.statusId || '');
        const idx = store.statuses.findIndex((s) => s.id === statusId && s.userId === currentUserId);
        if (idx === -1) return;
        store.statuses.splice(idx, 1);
        scheduleSave();
        broadcastAll('status:deleted', { statusId });
        return;
      }

      // === WebRTC Call Signaling ===
      if (event === 'call:initiate') {
        const callId = String(payload.callId || crypto.randomUUID());
        const conversationId = String(payload.conversationId || '');
        const callType = payload.callType === 'audio' ? 'audio' : 'video';
        const conv = store.conversations[conversationId];
        if (!conv || !conv.memberIds.includes(currentUserId)) return;

        const calleeIds = conv.memberIds.filter((id) => id !== currentUserId);
        if (calleeIds.length === 0) return;

        if (conv.type === 'dm' && isBlockedBetween(currentUserId, calleeIds[0])) {
          sendToUser(currentUserId, 'call:unavailable', {
            callId,
            conversationId,
            reason: 'Call unavailable because this contact is blocked.',
          });
          return;
        }

        const onlineCallees = calleeIds.filter((id) => isUserOnline(id));
        const call: CallRecord = {
          id: callId,
          conversationId,
          callerId: currentUserId,
          calleeIds,
          callType,
          status: onlineCallees.length > 0 ? 'ringing' : 'missed',
          startedAt: Date.now(),
        };

        if (onlineCallees.length === 0) {
          call.endedAt = Date.now();
          appendCallLogMessage(call);
          sendToUser(currentUserId, 'call:unavailable', {
            callId,
            conversationId,
            reason: 'User is currently offline',
          });
          return;
        }

        activeCalls.set(callId, call);
        sendToUser(currentUserId, 'call:ringing', { call });

        for (const targetId of onlineCallees) {
          sendToUser(targetId, 'call:incoming', {
            call,
            fromUser: me,
            conversation: conv,
          });
        }
        return;
      }

      if (event === 'call:accept') {
        const callId = String(payload.callId || '');
        const call = activeCalls.get(callId);
        if (!call) return;

        if (!call.answeredAt) {
          call.status = 'active';
          call.answeredAt = Date.now();
        }

        sendToUser(call.callerId, 'call:accepted', {
          callId,
          byUserId: currentUserId,
          byUser: me,
          audioOnlyAccept: Boolean(payload.audioOnlyAccept),
        });
        for (const cid of call.calleeIds) {
          if (cid !== currentUserId) {
            sendToUser(cid, 'call:accepted', {
              callId,
              byUserId: currentUserId,
              byUser: me,
              audioOnlyAccept: Boolean(payload.audioOnlyAccept),
            });
          }
        }
        return;
      }

      if (event === 'call:reject') {
        const callId = String(payload.callId || '');
        const call = activeCalls.get(callId);
        if (!call) return;

        if (call.calleeIds.length <= 1) {
          call.status = 'declined';
          call.endedAt = Date.now();
          activeCalls.delete(callId);
          appendCallLogMessage(call);
          sendToUser(call.callerId, 'call:rejected', {
            callId,
            byUserId: currentUserId,
            reason: typeof payload.reason === 'string' ? payload.reason : 'Declined',
          });
        } else {
          sendToUser(call.callerId, 'call:rejected', {
            callId,
            byUserId: currentUserId,
            reason: 'Declined',
          });
        }
        return;
      }

      if (event === 'call:end') {
        const callId = String(payload.callId || '');
        const call = activeCalls.get(callId);
        if (!call) return;

        const now = Date.now();
        call.endedAt = now;
        if (call.answeredAt) {
          call.status = 'completed';
          call.durationSec = Math.max(1, Math.round((now - call.answeredAt) / 1000));
        } else {
          call.status = currentUserId === call.callerId ? 'cancelled' : 'missed';
        }
        activeCalls.delete(callId);
        appendCallLogMessage(call);

        const allParticipants = [call.callerId, ...call.calleeIds];
        for (const pid of allParticipants) {
          if (pid !== currentUserId) {
            sendToUser(pid, 'call:ended', {
              callId,
              byUserId: currentUserId,
            });
          }
        }
        return;
      }

      if (event === 'webrtc:offer' || event === 'webrtc:answer' || event === 'webrtc:ice-candidate') {
        const toUserId = String(payload.toUserId || '');
        if (!toUserId) return;
        sendToUser(toUserId, event, {
          ...payload,
          fromUserId: currentUserId,
        });
        return;
      }

      if (event === 'call:media-state') {
        const callId = String(payload.callId || '');
        const call = activeCalls.get(callId);
        if (!call) return;
        const targets = [call.callerId, ...call.calleeIds].filter((id) => id !== currentUserId);
        for (const tid of targets) {
          sendToUser(tid, 'call:media-state', {
            callId,
            fromUserId: currentUserId,
            audioMuted: Boolean(payload.audioMuted),
            videoOff: Boolean(payload.videoOff),
            screenSharing: Boolean(payload.screenSharing),
            onHold: Boolean(payload.onHold),
          });
        }
        return;
      }

      if (event === 'call:reaction') {
        const callId = String(payload.callId || '');
        const emoji = String(payload.emoji || '');
        const call = activeCalls.get(callId);
        if (!call || !emoji) return;
        const targets = [call.callerId, ...call.calleeIds].filter((id) => id !== currentUserId);
        for (const tid of targets) {
          sendToUser(tid, 'call:reaction', {
            callId,
            fromUserId: currentUserId,
            fromName: me.name,
            emoji,
          });
        }
        return;
      }
    });

    ws.on('close', () => {
      if (!currentUserId) return;
      const sockets = userSockets.get(currentUserId);
      if (sockets) {
        sockets.delete(ws);
        if (sockets.size === 0) {
          userSockets.delete(currentUserId);
          const user = store.users[currentUserId];
          if (user) {
            user.online = false;
            user.lastSeen = Date.now();
            scheduleSave();
            broadcastAll('user:updated', { user });
          }

          for (const [callId, call] of activeCalls.entries()) {
            if (call.callerId === currentUserId || (call.calleeIds.length === 1 && call.calleeIds[0] === currentUserId)) {
              call.endedAt = Date.now();
              if (call.answeredAt) {
                call.status = 'completed';
                call.durationSec = Math.max(1, Math.round((call.endedAt - call.answeredAt) / 1000));
              } else {
                call.status = 'missed';
              }
              activeCalls.delete(callId);
              appendCallLogMessage(call);
              for (const pid of [call.callerId, ...call.calleeIds]) {
                if (pid !== currentUserId) {
                  sendToUser(pid, 'call:ended', { callId, byUserId: currentUserId });
                }
              }
            }
          }
        }
      }
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BaatCheet server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
