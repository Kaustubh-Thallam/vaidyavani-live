import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../lib/auth-store';
import { api, ApiError } from '../lib/api-client';
import { clearAllDrafts } from '../lib/offline-queue';
import type { AuthUser } from '@vaidyavani/shared';

/** Fetch current user on mount (uses the httpOnly cookie). */
export function useAuth() {
  const { user, setUser, logout: clearStore } = useAuthStore();

  const { isLoading, error } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const res = await api.me();
        setUser(res.user);
        return res.user;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearStore();
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  return { user, isLoading, error };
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
      void clearAllDrafts();
      clearStore();
      queryClient.clear();
      navigate('/login');
    },
  });
}

