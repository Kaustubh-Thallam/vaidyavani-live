import type { AuthResponse } from '@vaidyavani/shared';

const BASE = '/api/v1';

class ApiClient {
  private csrfToken: string | null = null;

  async fetchCsrf(): Promise<string> {
    const res = await fetch(`${BASE}/auth/csrf`, { credentials: 'include' });
    const data = await res.json();
    this.csrfToken = data.csrfToken;
    return this.csrfToken!;
  }

  private async request<T>(
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    // Add CSRF token for state-changing requests
    if (this.csrfToken && !['GET', 'HEAD'].includes(options.method || 'GET')) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    const res = await fetch(`${BASE}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });

    // If 401 on an authenticated call, try refresh once (never mask 401 on /auth/login)
    if (res.status === 401 && !path.includes('/auth/refresh') && !path.includes('/auth/login')) {
      const refreshRes = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });

      if (refreshRes.ok) {
        // Retry original request
        const retryRes = await fetch(`${BASE}${path}`, {
          ...options,
          headers,
          credentials: 'include',
        });
        if (!retryRes.ok) {
          const err = await retryRes.json().catch(() => ({}));
          throw new ApiError(retryRes.status, err.error?.code || 'ERROR', err.error?.message || 'Request failed');
        }
        return retryRes.json() as Promise<T>;
      }

      // Refresh failed — user needs to sign in again
      throw new ApiError(401, 'SESSION_EXPIRED', 'Session expired. Please sign in again.');
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.error?.code || 'ERROR', err.error?.message || 'Request failed', err.error?.details);
    }

    return res.json() as Promise<T>;
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    return this.request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  async logout(): Promise<void> {
    if (!this.csrfToken) await this.fetchCsrf();
    await this.request('/auth/logout', { method: 'POST' });
  }

  async me(): Promise<AuthResponse> {
    return this.request<AuthResponse>('/auth/me');
  }

  async get<T>(path: string): Promise<T> {
    return this.request<T>(path);
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  async patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const api = new ApiClient();

