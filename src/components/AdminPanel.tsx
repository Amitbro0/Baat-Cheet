import { useCallback, useEffect, useState } from 'react';
import {
  Shield,
  Users,
  MessageSquare,
  Activity,
  CircleDot,
  Eye,
  EyeOff,
  Ban,
  CheckCircle2,
  Trash2,
  KeyRound,
  RefreshCw,
  ArrowLeft,
  Megaphone,
  Search,
  Lock,
  LogOut,
  X,
  Mic,
  Video,
  Bell,
  AlertTriangle,
} from 'lucide-react';
import type { ChatMessage, Conversation, StatusPost, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { formatLastSeen } from '../utils/format';

interface AdminUser extends UserProfile {
  messageCount: number;
  pushSubCount?: number;
}

interface AdminConversation extends Conversation {
  messageCount: number;
  memberNames: string[];
}

interface ActivityLog {
  id: string;
  time: number;
  type: string;
  actor: string;
  detail: string;
}

interface DashboardData {
  stats: {
    totalUsers: number;
    onlineUsers: number;
    missingPermissions: number;
    suspendedUsers: number;
    hiddenUsers: number;
    totalConversations: number;
    totalMessages: number;
    activeCalls: number;
    activeStatuses: number;
  };
  settings: {
    autoDiscoverable: boolean;
    allowRegistrations: boolean;
  };
  users: AdminUser[];
  conversations: AdminConversation[];
  statuses: StatusPost[];
  activityLogs: ActivityLog[];
}

const ADMIN_TOKEN_KEY = 'baatcheet_admin_token_v1';

interface AdminPanelProps {
  onBack: () => void;
}

export function AdminPanel({ onBack }: AdminPanelProps) {
  const [token, setToken] = useState<string>(() => sessionStorage.getItem(ADMIN_TOKEN_KEY) || '');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loading, setLoading] = useState(false);

  const [data, setData] = useState<DashboardData | null>(null);
  const [tab, setTab] = useState<'users' | 'chats' | 'statuses' | 'activity'>('users');
  const [userFilter, setUserFilter] = useState<'all' | 'missing_perms'>('all');
  const [search, setSearch] = useState('');
  const [broadcastText, setBroadcastText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [resetPinUserId, setResetPinUserId] = useState<string | null>(null);
  const [newPinValue, setNewPinValue] = useState('');
  const [inspectConv, setInspectConv] = useState<{
    conv: AdminConversation;
    messages: ChatMessage[];
  } | null>(null);

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  };

  const apiCall = useCallback(
    async (path: string, method = 'GET', body?: unknown) => {
      const res = await fetch(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (res.status === 401 && path !== '/api/admin/login') {
        sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        setToken('');
        setData(null);
        throw new Error('Session expired. Please log in again.');
      }
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok || json.ok === false) {
        throw new Error(String(json.error || 'Request failed'));
      }
      return json;
    },
    [token]
  );

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const json = await apiCall('/api/admin/dashboard');
      setData(json as unknown as DashboardData);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [token, apiCall]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiCall('/api/admin/login', 'POST', { password });
      const tok = String(res.token || '');
      sessionStorage.setItem(ADMIN_TOKEN_KEY, tok);
      setToken(tok);
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Invalid password');
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    setToken('');
    setData(null);
  };

  if (!token) {
    return (
      <div className="min-h-screen w-screen bg-[#0B141A] text-[#E9EDEF] flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl bg-[#202C33] border border-white/10 shadow-2xl overflow-hidden">
          <div className="bg-[#008069] px-6 py-5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Shield className="w-6 h-6 text-white" />
              <div>
                <h1 className="text-base font-semibold text-white">BaatCheet Admin Panel</h1>
                <p className="text-xs text-white/80">Total Control & Moderation</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="text-xs text-white/90 hover:text-white flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>App</span>
            </button>
          </div>
          <form onSubmit={handleLogin} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#8696A0] mb-1.5">
                Admin Secret Password
              </label>
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#2A3942] focus-within:ring-2 focus-within:ring-[#00A884]">
                <Lock className="w-4 h-4 text-[#00A884]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Admin Password"
                  autoFocus
                  className="w-full bg-transparent text-sm text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none"
                />
              </div>
            </div>
            {loginError && <p className="text-xs text-red-400 font-medium">{loginError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-sm font-semibold transition-colors"
            >
              Unlock Admin Panel
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isUserMissingPerms = (u: AdminUser) => {
    const p = u.permissions;
    if (!p) return true;
    return p.notifications !== 'granted' || p.microphone !== 'granted' || p.camera !== 'granted';
  };

  const usersFiltered = (data?.users || []).filter((u) => {
    if (userFilter === 'missing_perms' && !isUserMissingPerms(u)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.handle.toLowerCase().includes(q) ||
      u.code.toLowerCase().includes(q)
    );
  });

  const convsFiltered = (data?.conversations || []).filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.groupCode || '').toLowerCase().includes(q) ||
      c.memberNames.some((n) => n.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen w-screen bg-[#0B141A] text-[#E9EDEF] flex flex-col">
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-[#00A884] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <header className="bg-[#202C33] border-b border-white/10 px-4 md:px-8 py-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-xl bg-[#2A3942] hover:bg-white/10 text-xs font-medium flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Chat</span>
          </button>
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#00A884]" />
            <h1 className="text-base md:text-lg font-semibold">BaatCheet Admin Control</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="px-3 py-2 rounded-xl bg-[#2A3942] hover:bg-white/10 text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-medium flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 md:p-6 space-y-6">
        {/* Stats */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-3">
            {[
              { label: 'Users', val: data.stats.totalUsers },
              { label: 'Online', val: data.stats.onlineUsers },
              { label: 'Missing Perms', val: data.stats.missingPermissions ?? 0, warn: (data.stats.missingPermissions ?? 0) > 0 },
              { label: 'Hidden', val: data.stats.hiddenUsers },
              { label: 'Suspended', val: data.stats.suspendedUsers },
              { label: 'Chats/Groups', val: data.stats.totalConversations },
              { label: 'Messages', val: data.stats.totalMessages },
              { label: 'Active Calls', val: data.stats.activeCalls },
              { label: 'Statuses', val: data.stats.activeStatuses },
            ].map((s) => (
              <div key={s.label} className="bg-[#202C33] border border-white/10 rounded-xl p-3">
                <div className="text-[11px] text-[#8696A0]">{s.label}</div>
                <div className={`text-xl font-bold mt-0.5 ${s.warn ? 'text-amber-400' : 'text-[#00A884]'}`}>
                  {s.val}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Global Controls & Broadcast */}
        {data && (
          <div className="bg-[#202C33] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={async () => {
                  await apiCall('/api/admin/settings', 'POST', {
                    autoDiscoverable: !data.settings.autoDiscoverable,
                  });
                  showNotice('Updated default contact visibility');
                  loadDashboard();
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  data.settings.autoDiscoverable
                    ? 'bg-[#00A884]/20 border-[#00A884]/40 text-[#25D366]'
                    : 'bg-[#2A3942] border-white/10 text-[#AEBAC1]'
                }`}
              >
                New Users in Contacts: {data.settings.autoDiscoverable ? 'SHOWN' : 'HIDDEN'}
              </button>

              <button
                type="button"
                onClick={async () => {
                  await apiCall('/api/admin/settings', 'POST', {
                    allowRegistrations: !data.settings.allowRegistrations,
                  });
                  showNotice('Updated registration setting');
                  loadDashboard();
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  data.settings.allowRegistrations
                    ? 'bg-[#00A884]/20 border-[#00A884]/40 text-[#25D366]'
                    : 'bg-red-500/20 border-red-500/40 text-red-400'
                }`}
              >
                Signups: {data.settings.allowRegistrations ? 'OPEN' : 'PAUSED'}
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!broadcastText.trim()) return;
                await apiCall('/api/admin/broadcast', 'POST', { message: broadcastText.trim() });
                setBroadcastText('');
                showNotice('Announcement sent to all online users');
                loadDashboard();
              }}
              className="flex w-full md:w-auto gap-2"
            >
              <input
                type="text"
                value={broadcastText}
                onChange={(e) => setBroadcastText(e.target.value)}
                placeholder="Send live announcement to all online users..."
                className="flex-1 md:w-72 px-3 py-2 rounded-xl bg-[#2A3942] text-xs text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#00A884]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        )}

        {/* Tabs & Search */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex gap-1.5 bg-[#202C33] p-1 rounded-xl border border-white/10 overflow-x-auto">
            {[
              { id: 'users', label: 'Users', icon: Users },
              { id: 'chats', label: 'Chats & Groups', icon: MessageSquare },
              { id: 'statuses', label: 'Statuses', icon: CircleDot },
              { id: 'activity', label: 'Activity Log', icon: Activity },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                  tab === t.id ? 'bg-[#00A884] text-white' : 'text-[#8696A0] hover:text-white'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#202C33] border border-white/10">
            <Search className="w-4 h-4 text-[#8696A0]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, number, or chat..."
              className="bg-transparent text-xs text-[#E9EDEF] placeholder:text-[#8696A0] focus:outline-none w-56"
            />
          </div>
        </div>

        {/* Tab: Users */}
        {tab === 'users' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#202C33] border border-white/10 rounded-xl p-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setUserFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    userFilter === 'all'
                      ? 'bg-[#00A884] text-white'
                      : 'bg-[#2A3942] text-[#AEBAC1] hover:text-white'
                  }`}
                >
                  All Users ({data?.users.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setUserFilter('missing_perms')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    userFilter === 'missing_perms'
                      ? 'bg-amber-500 text-[#111B21]'
                      : 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Missing Perms ({data?.stats.missingPermissions ?? 0})</span>
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiCall('/api/admin/user/request-permissions', 'POST', {
                      userId: 'all',
                    });
                    if (res.count) {
                      showNotice(
                        `Sent permission popup to ${res.count} user(s) (${res.onlineSent} online)`
                      );
                    } else {
                      showNotice(String(res.error || 'All users already granted permissions'));
                    }
                    loadDashboard();
                  } catch (err) {
                    showNotice(err instanceof Error ? err.message : 'Failed');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-[#111B21] text-xs font-semibold flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Force Popup (All Missing)</span>
              </button>
            </div>

            {usersFiltered.length === 0 ? (
              <div className="text-center py-12 text-xs text-[#8696A0]">No users found.</div>
            ) : (
              usersFiltered.map((u) => {
                const p = u.permissions;
                const badgeCls = (state?: string) =>
                  state === 'granted'
                    ? 'bg-[#00A884]/15 text-[#25D366] border-[#00A884]/30'
                    : state === 'denied'
                    ? 'bg-red-500/15 text-red-400 border-red-500/30'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                const stateLabel = (state?: string) =>
                  state === 'granted'
                    ? 'On'
                    : state === 'denied'
                    ? 'Blocked'
                    : state
                    ? 'Off'
                    : 'Not Set';

                return (
                <div
                  key={u.id}
                  className="bg-[#202C33] border border-white/10 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar
                      name={u.name}
                      avatarUrl={u.avatarUrl}
                      color={u.avatarColor}
                      size="md"
                      online={u.online}
                      showOnline
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold truncate">{u.name}</span>
                        <span className="text-xs font-mono-nums text-[#00A884]">{u.code}</span>
                        {u.hiddenFromDirectory && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold">
                            Hidden from Contacts
                          </span>
                        )}
                        {u.suspended && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 font-semibold">
                            Suspended
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#8696A0] mt-0.5">
                        {u.online ? 'Online now' : `Last seen ${formatLastSeen(u.lastSeen)}`} · {u.messageCount} msgs
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badgeCls(p?.microphone)}`}
                        >
                          <Mic className="w-3 h-3" />
                          <span>Mic: {stateLabel(p?.microphone)}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badgeCls(p?.camera)}`}
                        >
                          <Video className="w-3 h-3" />
                          <span>Cam: {stateLabel(p?.camera)}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badgeCls(p?.notifications)}`}
                        >
                          <Bell className="w-3 h-3" />
                          <span>Notif: {stateLabel(p?.notifications)}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                            p?.pushSubscribed || (u.pushSubCount ?? 0) > 0
                              ? 'bg-[#00A884]/15 text-[#25D366] border-[#00A884]/30'
                              : 'bg-white/5 text-[#8696A0] border-white/10'
                          }`}
                        >
                          Push: {p?.pushSubscribed || (u.pushSubCount ?? 0) > 0 ? 'Ready' : 'Off'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiCall('/api/admin/user/request-permissions', 'POST', {
                            userId: u.id,
                          });
                          showNotice(
                            res.onlineSent
                              ? `Sent live permission popup to ${u.name}!`
                              : `Queued permission popup for ${u.name} (will open on next visit)`
                          );
                          loadDashboard();
                        } catch (err) {
                          showNotice(err instanceof Error ? err.message : 'Failed');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1"
                      title="Force permission allow popup (Mic, Camera, Notifications) on user's screen"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>Ask Perms</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiCall('/api/admin/user/toggle-directory', 'POST', {
                          userId: u.id,
                          hiddenFromDirectory: !u.hiddenFromDirectory,
                        });
                        showNotice(u.hiddenFromDirectory ? `${u.name} shown in contacts` : `${u.name} hidden from contacts`);
                        loadDashboard();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#2A3942] hover:bg-white/10 text-xs font-medium flex items-center gap-1"
                      title="Show or hide in public Contacts tab"
                    >
                      {u.hiddenFromDirectory ? <Eye className="w-3.5 h-3.5 text-[#00A884]" /> : <EyeOff className="w-3.5 h-3.5 text-amber-400" />}
                      <span>{u.hiddenFromDirectory ? 'Show in Contacts' : 'Hide from Contacts'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await apiCall('/api/admin/user/toggle-suspend', 'POST', {
                          userId: u.id,
                          suspended: !u.suspended,
                        });
                        showNotice(u.suspended ? `${u.name} unsuspended` : `${u.name} suspended`);
                        loadDashboard();
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 ${
                        u.suspended
                          ? 'bg-[#00A884]/20 text-[#25D366] hover:bg-[#00A884]/30'
                          : 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      {u.suspended ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                      <span>{u.suspended ? 'Unban' : 'Suspend'}</span>
                    </button>

                    {resetPinUserId === u.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={newPinValue}
                          onChange={(e) => setNewPinValue(e.target.value)}
                          placeholder="New PIN"
                          className="w-24 px-2 py-1 rounded-lg bg-[#2A3942] text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiCall('/api/admin/user/reset-pin', 'POST', {
                                userId: u.id,
                                newPin: newPinValue,
                              });
                              setResetPinUserId(null);
                              setNewPinValue('');
                              showNotice(`PIN reset for ${u.name}`);
                            } catch (err) {
                              showNotice(err instanceof Error ? err.message : 'Failed');
                            }
                          }}
                          className="px-2 py-1 rounded-lg bg-[#00A884] text-white text-xs"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetPinUserId(null);
                            setNewPinValue('');
                          }}
                          className="px-1.5 py-1 text-xs text-[#8696A0]"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setResetPinUserId(u.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#2A3942] hover:bg-white/10 text-xs font-medium flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Reset PIN</span>
                      </button>
                    )}

                    {confirmDeleteUserId === u.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiCall('/api/admin/user/delete', 'POST', { userId: u.id });
                            setConfirmDeleteUserId(null);
                            showNotice(`Permanently deleted ${u.name}`);
                            loadDashboard();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserId(null)}
                          className="px-2 py-1.5 text-xs text-[#8696A0]"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUserId(u.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-medium flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
                );
              })
            )}
          </div>
        )}

        {/* Tab: Chats & Groups */}
        {tab === 'chats' && (
          <div className="space-y-2.5">
            {convsFiltered.length === 0 ? (
              <div className="text-center py-12 text-xs text-[#8696A0]">No conversations found.</div>
            ) : (
              convsFiltered.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#202C33] border border-white/10 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-0.5 rounded-md bg-[#2A3942] text-[#00A884] uppercase font-semibold">
                        {c.type}
                      </span>
                      <span className="text-sm font-semibold">
                        {c.name || c.memberNames.join(' ↔ ')}
                      </span>
                      {c.groupCode && (
                        <span className="text-xs font-mono-nums text-[#8696A0]">{c.groupCode}</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8696A0] mt-1">
                      Members: {c.memberNames.join(', ')} · {c.messageCount} messages
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiCall('/api/admin/conversation/messages', 'POST', {
                          conversationId: c.id,
                        });
                        setInspectConv({
                          conv: c,
                          messages: (res.messages as ChatMessage[]) || [],
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#2A3942] hover:bg-white/10 text-xs font-medium flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Messages</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiCall('/api/admin/conversation/delete', 'POST', {
                          conversationId: c.id,
                        });
                        showNotice('Conversation deleted');
                        loadDashboard();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-medium flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab: Statuses */}
        {tab === 'statuses' && (
          <div className="space-y-2.5">
            {(data?.statuses || []).length === 0 ? (
              <div className="text-center py-12 text-xs text-[#8696A0]">No active statuses.</div>
            ) : (
              (data?.statuses || []).map((s) => {
                const owner = data?.users.find((u) => u.id === s.userId);
                return (
                  <div
                    key={s.id}
                    className="bg-[#202C33] border border-white/10 rounded-xl p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">
                        {owner?.name || s.userId}{' '}
                        <span className="text-xs text-[#8696A0] font-normal">({s.kind})</span>
                      </div>
                      <div className="text-xs text-[#AEBAC1] truncate mt-0.5">
                        {s.text || s.caption || 'Image status'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiCall('/api/admin/status/delete', 'POST', { statusId: s.id });
                        showNotice('Status deleted');
                        loadDashboard();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-medium flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Tab: Activity Log */}
        {tab === 'activity' && (
          <div className="bg-[#202C33] border border-white/10 rounded-xl divide-y divide-white/5">
            {(data?.activityLogs || []).length === 0 ? (
              <div className="text-center py-12 text-xs text-[#8696A0]">No activity recorded yet.</div>
            ) : (
              (data?.activityLogs || []).map((log) => (
                <div key={log.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono-nums text-[#00A884] mr-2">[{log.type}]</span>
                    <span className="font-semibold text-white mr-1.5">{log.actor}:</span>
                    <span className="text-[#AEBAC1]">{log.detail}</span>
                  </div>
                  <span className="text-[11px] text-[#8696A0] shrink-0">
                    {new Date(log.time).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Inspect Messages Modal */}
      {inspectConv && (
        <div
          onClick={() => setInspectConv(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[80vh] bg-[#202C33] border border-white/10 rounded-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="text-sm font-semibold truncate">
                {inspectConv.conv.name || inspectConv.conv.memberNames.join(' ↔ ')}
              </div>
              <button type="button" onClick={() => setInspectConv(null)} className="text-[#8696A0] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2 text-xs">
              {inspectConv.messages.length === 0 ? (
                <div className="text-center text-[#8696A0] py-8">No messages in this conversation.</div>
              ) : (
                inspectConv.messages.map((m) => (
                  <div key={m.id} className="bg-[#111B21] rounded-xl p-2.5">
                    <div className="flex justify-between text-[11px] text-[#00A884] mb-0.5">
                      <span className="font-semibold">{m.senderName}</span>
                      <span className="text-[#8696A0]">{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="text-[#E9EDEF] break-words">
                      {m.text || `[${m.kind}] ${m.fileName || ''}`}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
