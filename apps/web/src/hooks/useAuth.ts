import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../lib/auth-store';
import { api, ApiError } from '../lib/api-client';
import { clearAllDrafts } from '../lib/offline-queue';
import type { AuthUser } from '@vaidyavani/shared';

const SESSION_HINT_KEY = 'vv_has_session';

const PUBLIC_ONLY_PREFIXES = [
  '/welcome',
  '/login',
  '/book',
  '/simulation',
  '/showcase',
  '/architecture',
  '/display',
  '/known-limits',
  '/care-card',
  '/m',
  '/t',
  '/forbidden',
];

function isPublicOnlyPathname(pathname: string): boolean {
  if (pathname === '/') return true;
  return PUBLIC_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Fetch current user on mount (uses the httpOnly cookie). */
export function useAuth() {
  const { user, setUser, logout: clearStore } = useAuthStore();
  const hasSessionHint = typeof window !== 'undefined' && window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  const shouldCheckSession = hasSessionHint || !isPublicOnlyPathname(currentPath);

  const { isLoading, error } = useQuery({
    queryKey: ['auth', 'me'],
    enabled: shouldCheckSession,
    queryFn: async () => {
      try {
        const res = await api.me();
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(SESSION_HINT_KEY, '1');
        }
        setUser(res.user);
        return res.user;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(SESSION_HINT_KEY);
          }
          clearStore();
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  return { user, isLoading: shouldCheckSession ? isLoading : false, error };
}

/** Login mutation. */
export function useLogin() {
  const setUser = useAuthStore((s) => s.setUser);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      const res = await api.login(email, password);
      return res.user;
    },
    onSuccess: (user: AuthUser) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(SESSION_HINT_KEY, '1');
      }
      void clearAllDrafts();
      setUser(user);
      queryClient.setQueryData(['auth', 'me'], user);
      navigate('/');
    },
  });
}

/** Logout mutation. */
export function useLogout() {
  const clearStore = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        await api.fetchCsrf();
        await api.logout();
      } catch {
        // Clear local state even if server logout fails
      }
    },
    onSettled: () => {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(SESSION_HINT_KEY);
      }
      void clearAllDrafts();
      clearStore();
      queryClient.clear();
      navigate('/login');
    },
  });
}

