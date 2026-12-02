import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isBackendConfigured, backend, neonAuth, type BackendSession } from '../lib/backend';
import type { UserProfile } from '../domain/models';
import { ensureProfile, fetchInvitations, type PendingInvitation } from '../data/authService';
import { buildDefaultAvatar, getDefaultDisplayName } from '../domain/profileDefaults';
import { useRemoteRefresh } from '../hooks/useRemoteRefresh';

export type { UserProfile } from '../domain/models';
export type { PendingInvitation } from '../data/authService';

type AuthContextType = {
  isConfigured: boolean;
  requiresAuth: boolean;
  isAuthLoading: boolean;
  isPasswordRecovery: boolean;
  isCodeSent: boolean;
  session: BackendSession | null;
  userEmail: string | null;
  profile: UserProfile | null;
  pendingInvitations: PendingInvitation[];
  authError: string | null;
  authNotice: string | null;
  clearAuthFeedback: () => void;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string) => Promise<void>;
  sendLoginCode: (email: string) => Promise<void>;
  verifyLoginCode: (email: string, token: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  cancelPasswordRecovery: () => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateMyProfile: (updates: Partial<UserProfile>) => Promise<void>;
  acceptInvitation: (invitationId: string) => Promise<void>;
  declineInvitation: (invitationId: string) => Promise<void>;
  refreshAuthData: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const AUTH_SITE_URL = import.meta.env.VITE_AUTH_SITE_URL;

function readPasswordResetToken() {
  if (window.location.pathname !== '/reset-password') return null;
  return new URLSearchParams(window.location.search).get('token');
}

function isLocalHost() {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
}

function getAuthRedirectUrl(path: string) {
  const origin = window.location.origin === 'null' ? AUTH_SITE_URL : window.location.origin;
  return origin ? new URL(path, origin).toString() : undefined;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [resetToken, setResetToken] = useState(readPasswordResetToken);
  const [session, setSession] = useState<BackendSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pendingInvitations, setPendingInvitations] = useState<PendingInvitation[]>([]);
  const previousInvitations = useRef<{ userId: string; ids: Set<string> } | null>(null);
  const sessionRequest = useRef(0);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const isPasswordRecovery = Boolean(resetToken);
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const isConfigured = isBackendConfigured;
  const authModeOverride = import.meta.env.VITE_REQUIRE_AUTH?.toLowerCase();
  const requiresAuth = useMemo(() => {
    if (authModeOverride === 'true') {
      return true;
    }
    if (authModeOverride === 'false') {
      return false;
    }

    if (!isConfigured) {
      return false;
    }

    if (typeof window !== 'undefined' && window.desktopApi?.isDesktopApp) {
      return false;
    }

    return !isLocalHost();
  }, [authModeOverride, isConfigured]);

  const refreshAuthData = useCallback(async () => {
    if (!session || isPasswordRecovery) {
      setProfile(null);
      setPendingInvitations([]);
      return;
    }

    try {
      const [nextProfile, nextInvitations] = await Promise.all([
        ensureProfile(session),
        fetchInvitations(session.user.email ?? null),
      ]);
      setProfile(nextProfile);
      setPendingInvitations(nextInvitations);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const isTableMissing = errorMessage.includes('schema cache') || errorMessage.includes('does not exist') || errorMessage.includes('relation');
      if (isTableMissing) {
        console.warn('Bảng hồ sơ Neon chưa sẵn sàng.', error);
        const email = session.user.email?.toLowerCase() ?? '';
        setProfile({
          id: session.user.id,
          email,
          displayName: getDefaultDisplayName(email),
          avatar: buildDefaultAvatar(session.user.id),
        });
        setPendingInvitations([]);
        return;
      }
      throw error;
    }
  }, [isPasswordRecovery, session]);

  const clearAuthFeedback = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const adoptSession = useCallback(async (authSession: BackendSession | null) => {
    const request = ++sessionRequest.current;
    try {
      if (!backend || !authSession) {
        setSession(null);
        return;
      }
      let identityResult = await backend.rpc('get_my_app_identity').maybeSingle();
      if (request !== sessionRequest.current) return;
      if ((!identityResult.data || Array.isArray(identityResult.data)) &&
        (!identityResult.error || identityResult.status === 401)) {
        // A valid login may initially reach the data API with a stale JWT.
        const fresh = await backend.auth.getSession({ forceFetch: true });
        if (request !== sessionRequest.current) return;
        if (fresh.error) throw fresh.error;
        if (!fresh.data.session || fresh.data.session.user.id !== authSession.user.id) {
          setSession(null);
          setAuthError('Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại.');
          return;
        }
        authSession = fresh.data.session;
        identityResult = await backend.rpc('get_my_app_identity').maybeSingle();
      }
      if (request !== sessionRequest.current) return;
      if (identityResult.error) throw identityResult.error;
      const identity = identityResult.data as { id?: string; email?: string } | null;
      if (!identity?.id || !identity.email) {
        setSession(null);
        setAuthError(authSession.user.email_confirmed_at
          ? 'Mật khẩu đã được chấp nhận, nhưng ứng dụng chưa mở được hồ sơ. Hãy tải lại trang và thử lại.'
          : 'Hãy xác minh email để tiếp tục đăng nhập.');
        return;
      }
      const nextSession = {
        ...authSession,
        user: { ...authSession.user, id: identity.id, email: identity.email },
      };
      const { user } = nextSession;
      setSession((existing) => existing?.user.id === user.id && existing.user.email === user.email
        ? existing
        : nextSession);
      setIsCodeSent(false);
      setAuthError(null);
    } catch {
      if (request === sessionRequest.current) {
        setSession(null);
        setAuthError('Không thể kiểm tra danh tính tài khoản. Hãy thử lại.');
      }
    } finally {
      if (request === sessionRequest.current) setIsAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!backend) {
      setResetToken(null);
      setIsAuthLoading(false);
      return;
    }

    let mounted = true;
    const { data } = backend.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) void adoptSession(nextSession);
    });

    return () => {
      mounted = false;
      sessionRequest.current += 1;
      data.subscription.unsubscribe();
    };
  }, [adoptSession]);

  useEffect(() => {
    if (!session || isPasswordRecovery) {
      setProfile(null);
      setPendingInvitations([]);
      return;
    }

    void refreshAuthData().catch((error) => {
      console.error('Failed to load auth data', error);
      setAuthError('Không thể tải hồ sơ tài khoản.');
    });

  }, [isPasswordRecovery, refreshAuthData, session]);

  const refreshInvitations = useCallback(async () => {
    if (!session?.user.email || isPasswordRecovery) return;

    const invitations = await fetchInvitations(session.user.email);
    const previous = previousInvitations.current;
    if (previous?.userId !== session.user.id) return;

    if (invitations.some((invitation) => !previous.ids.has(invitation.id))) {
      window.dispatchEvent(new CustomEvent('new_trip_invitation_event'));
    }
    previousInvitations.current = { userId: session.user.id, ids: new Set(invitations.map(({ id }) => id)) };
    setPendingInvitations(invitations);
  }, [isPasswordRecovery, session?.user.email, session?.user.id]);

  useEffect(() => {
    previousInvitations.current = session && !isPasswordRecovery
      ? { userId: session.user.id, ids: new Set(pendingInvitations.map(({ id }) => id)) }
      : null;
  }, [isPasswordRecovery, pendingInvitations, session]);

  useRemoteRefresh(Boolean(session?.user.email) && !isPasswordRecovery, refreshInvitations);

  const contextValue = useMemo<AuthContextType>(() => ({
    isConfigured,
    requiresAuth,
    isAuthLoading,
    isPasswordRecovery,
    isCodeSent,
    session,
    userEmail: session?.user.email ?? null,
    profile,
    pendingInvitations,
    authError,
    authNotice,
    clearAuthFeedback,
    signInWithPassword: async (email: string, password: string) => {
      if (!backend) {
        throw new Error('Chưa cấu hình kết nối Neon');
      }

      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await backend.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        setAuthNotice(null);
        setAuthError('Email hoặc mật khẩu không đúng.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice(null);
      setIsCodeSent(false);
      await adoptSession(data.session);
    },
    signUpWithPassword: async (email: string, password: string) => {
      if (!backend) {
        throw new Error('Chưa cấu hình kết nối Neon');
      }

      const normalizedEmail = email.trim().toLowerCase();
      const { data, error } = await backend.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl('/auth/callback'),
        },
      });

      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể tạo tài khoản bằng mật khẩu.');
        throw error;
      }

      setAuthError(null);
      setIsCodeSent(false);
      setAuthNotice(
        data.session
          ? 'Tài khoản đã được tạo và bạn đã được đăng nhập.'
          : 'Tài khoản đã được tạo. Hãy chọn đăng nhập bằng OTP để xác minh email.',
      );
      if (data.session) await adoptSession(data.session);
    },
    sendLoginCode: async (email: string) => {
      if (!backend) {
        throw new Error('Chưa cấu hình kết nối Neon');
      }

      const normalizedEmail = email.trim().toLowerCase();
      const { error } = await backend.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: getAuthRedirectUrl('/auth/callback'),
        },
      });

      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể gửi mã đăng nhập.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice('Mã xác thực đã được gửi tới email của bạn.');
      setIsCodeSent(true);
    },
    verifyLoginCode: async (email: string, token: string) => {
      if (!backend) {
        throw new Error('Chưa cấu hình kết nối Neon');
      }

      const { data, error } = await backend.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: token.trim(),
        type: 'email',
      });

      if (error) {
        setAuthNotice(null);
        setAuthError('Mã xác thực không hợp lệ hoặc đã hết hạn.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice(null);
      setIsCodeSent(false);
      await adoptSession(data.session);
    },
    sendPasswordReset: async (email: string) => {
      if (!backend) {
        throw new Error('Chưa cấu hình kết nối Neon');
      }

      const normalizedEmail = email.trim().toLowerCase();
      const redirectTo = getAuthRedirectUrl('/reset-password');
      const { error } = await backend.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo,
      });

      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể gửi email đặt lại mật khẩu.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice('Email đặt lại mật khẩu đã được gửi. Hãy mở liên kết để quay lại ứng dụng và đặt mật khẩu mới.');
    },
    cancelPasswordRecovery: async () => {
      setResetToken(null);
      setAuthError(null);
      setAuthNotice(null);
    },
    signOut: async () => {
      if (!backend) return;

      const { error } = await backend.auth.signOut();
      if (error) {
        setAuthError('Không thể đăng xuất tài khoản.');
        throw error;
      }

      setResetToken(null);
      await adoptSession(null);
      setProfile(null);
      setPendingInvitations([]);
      setIsCodeSent(false);
      setAuthError(null);
      setAuthNotice(null);
    },
    resetPassword: async (password: string) => {
      if (!neonAuth || !resetToken) throw new Error('Liên kết đặt lại mật khẩu không hợp lệ.');

      const { error } = await neonAuth.resetPassword({ newPassword: password, token: resetToken });
      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể cập nhật mật khẩu. Kiểm tra mật khẩu hoặc yêu cầu liên kết mới.');
        throw error;
      }

      await adoptSession(null);
      setResetToken(null);
      setAuthError(null);
      setAuthNotice('Mật khẩu đã được cập nhật.');
    },
    changePassword: async (currentPassword: string, newPassword: string) => {
      if (!neonAuth || !session) throw new Error('Hãy đăng nhập để đổi mật khẩu.');

      const { error } = await neonAuth.changePassword({ currentPassword, newPassword });
      if (error) throw new Error('Không thể đổi mật khẩu. Hãy kiểm tra mật khẩu hiện tại hoặc chọn Quên mật khẩu.');
    },
    updateMyProfile: async (updates: Partial<UserProfile>) => {
      if (!backend || !session) {
        return;
      }

      const { error } = await backend
        .from('profiles')
        .update({
          display_name: updates.displayName,
          avatar_url: updates.avatar,
          phone: updates.phone,
          birthdate: updates.birthdate,
          bio: updates.bio,
        })
        .eq('id', session.user.id);

      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể cập nhật hồ sơ cá nhân.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice('Hồ sơ cá nhân đã được cập nhật.');
      await refreshAuthData();
    },
    acceptInvitation: async (invitationId: string) => {
      if (!backend || !session) {
        return;
      }

      const invitation = pendingInvitations.find((item) => item.id === invitationId);
      if (!invitation) {
        return;
      }

      const { error } = await backend.rpc('accept_trip_invitation', {
        target_invitation_id: invitation.id,
      });
      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể tham gia chuyến đi.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice('Bạn đã nhận quyền truy cập chuyến đi.');
      await refreshAuthData();
    },
    declineInvitation: async (invitationId: string) => {
      if (!backend) {
        return;
      }

      const { error } = await backend
        .from('trip_invitations')
        .update({
          status: 'declined',
        })
        .eq('id', invitationId);

      if (error) {
        setAuthNotice(null);
        setAuthError('Không thể từ chối lời mời.');
        throw error;
      }

      setAuthError(null);
      setAuthNotice('Lời mời đã được từ chối.');
      await refreshAuthData();
    },
    refreshAuthData,
  }), [adoptSession, resetToken, authError, authNotice, clearAuthFeedback, isAuthLoading, isCodeSent, isConfigured, isPasswordRecovery, pendingInvitations, profile, refreshAuthData, requiresAuth, session]);

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}
