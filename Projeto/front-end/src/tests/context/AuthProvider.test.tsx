import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthProvider';
import { useAuth } from '../../context/useAuth';
import { ApiError, type ApiClient, type AuthSession } from '../../services/api';
import type { SessionStore } from '../../services/sessionStorage';
import { createFakeApi, createMemorySessionStore, testSession, testUser } from '../helpers';

function AuthConsumer() {
  const { user, loading, login, logout } = useAuth();
  if (loading) return <p>carregando</p>;
  return (
    <div>
      <p>{user ? `logado como ${user.name}` : 'deslogado'}</p>
      <button onClick={() => login('google-id-token').catch(() => {})}>entrar</button>
      <button onClick={() => logout()}>sair</button>
    </div>
  );
}

function renderWithAuth(api: ApiClient, sessionStore: SessionStore, refreshIntervalMs?: number) {
  return render(
    <AuthProvider api={api} sessionStore={sessionStore} refreshIntervalMs={refreshIntervalMs}>
      <AuthConsumer />
    </AuthProvider>,
  );
}

describe('AuthContext', () => {
  it('starts logged out when there is no saved session', () => {
    const api = createFakeApi();
    renderWithAuth(api, createMemorySessionStore());

    expect(screen.getByText('deslogado')).toBeInTheDocument();
    expect(api.refreshSession).not.toHaveBeenCalled();
  });

  it('logs in with the Google token and saves the session', async () => {
    const user = userEvent.setup();
    const api = createFakeApi();
    const store = createMemorySessionStore();
    renderWithAuth(api, store);

    await user.click(screen.getByRole('button', { name: 'entrar' }));

    expect(await screen.findByText(`logado como ${testUser.name}`)).toBeInTheDocument();
    expect(api.loginWithGoogle).toHaveBeenCalledWith('google-id-token');
    expect(store.save).toHaveBeenCalledWith(testSession);
  });

  it('stays logged out when the API rejects the login', async () => {
    const user = userEvent.setup();
    const api = createFakeApi({ loginWithGoogle: vi.fn().mockRejectedValue(new Error('403')) });
    const store = createMemorySessionStore();
    renderWithAuth(api, store);

    await user.click(screen.getByRole('button', { name: 'entrar' }));

    await waitFor(() => expect(api.loginWithGoogle).toHaveBeenCalled());
    expect(screen.getByText('deslogado')).toBeInTheDocument();
    expect(store.save).not.toHaveBeenCalled();
  });

  it('logs out, clears the saved session and notifies the API', async () => {
    const user = userEvent.setup();
    const api = createFakeApi();
    const store = createMemorySessionStore(testSession);
    renderWithAuth(api, store);
    await screen.findByText(`logado como ${testUser.name}`);

    await user.click(screen.getByRole('button', { name: 'sair' }));

    expect(screen.getByText('deslogado')).toBeInTheDocument();
    expect(store.clear).toHaveBeenCalled();
    expect(api.logout).toHaveBeenCalledWith(testSession.token);
  });

  it('logs out locally even if the API fails', async () => {
    const user = userEvent.setup();
    const api = createFakeApi({ logout: vi.fn().mockRejectedValue(new Error('offline')) });
    renderWithAuth(api, createMemorySessionStore(testSession));
    await screen.findByText(`logado como ${testUser.name}`);

    await user.click(screen.getByRole('button', { name: 'sair' }));

    expect(screen.getByText('deslogado')).toBeInTheDocument();
  });

  it('restores a saved session by renewing it with the API', async () => {
    const renewed: AuthSession = { token: 'renewed-token', user: testUser };
    const api = createFakeApi({ refreshSession: vi.fn(async () => renewed) });
    const store = createMemorySessionStore(testSession);
    renderWithAuth(api, store);

    expect(screen.getByText('carregando')).toBeInTheDocument();
    expect(await screen.findByText(`logado como ${testUser.name}`)).toBeInTheDocument();
    expect(api.refreshSession).toHaveBeenCalledWith(testSession.token);
    expect(store.save).toHaveBeenCalledWith(renewed);
  });

  it('discards a saved session the API no longer accepts', async () => {
    const api = createFakeApi({ refreshSession: vi.fn().mockRejectedValue(new Error('401')) });
    const store = createMemorySessionStore(testSession);
    renderWithAuth(api, store);

    expect(await screen.findByText('deslogado')).toBeInTheDocument();
    expect(store.clear).toHaveBeenCalled();
  });

  describe('session renewal', () => {
    const sessionWith = (token: string): AuthSession => ({ token, user: testUser });

    it('renews the session periodically, always with the latest token', async () => {
      const refreshSession = vi
        .fn<ApiClient['refreshSession']>()
        .mockResolvedValueOnce(sessionWith('token-1'))
        .mockResolvedValueOnce(sessionWith('token-2'))
        .mockResolvedValue(sessionWith('token-3'));
      const store = createMemorySessionStore(testSession);
      renderWithAuth(createFakeApi({ refreshSession }), store, 30);

      await waitFor(() => expect(refreshSession.mock.calls.length).toBeGreaterThanOrEqual(3));
      expect(refreshSession.mock.calls.map(([token]) => token).slice(0, 3)).toEqual([
        testSession.token,
        'token-1',
        'token-2',
      ]);
      await waitFor(() => expect(store.load()).toEqual(sessionWith('token-3')));
      expect(screen.getByText(`logado como ${testUser.name}`)).toBeInTheDocument();
    });

    it('logs out when the API refuses the renewal with 401', async () => {
      const refreshSession = vi
        .fn<ApiClient['refreshSession']>()
        .mockResolvedValueOnce(testSession)
        .mockRejectedValue(new ApiError(401, 'Sessão expirada'));
      const store = createMemorySessionStore(testSession);
      renderWithAuth(createFakeApi({ refreshSession }), store, 30);

      expect(await screen.findByText(`logado como ${testUser.name}`)).toBeInTheDocument();
      expect(await screen.findByText('deslogado')).toBeInTheDocument();
      expect(store.clear).toHaveBeenCalled();
    });

    it('keeps the session when the renewal fails for another reason', async () => {
      const refreshSession = vi
        .fn<ApiClient['refreshSession']>()
        .mockResolvedValueOnce(testSession)
        .mockRejectedValue(new ApiError(0, 'Não foi possível conectar ao servidor.'));
      const store = createMemorySessionStore(testSession);
      renderWithAuth(createFakeApi({ refreshSession }), store, 30);

      await waitFor(() => expect(refreshSession.mock.calls.length).toBeGreaterThanOrEqual(3));
      expect(screen.getByText(`logado como ${testUser.name}`)).toBeInTheDocument();
      expect(store.clear).not.toHaveBeenCalled();
    });

    it('renews when the tab becomes visible after the interval has passed', async () => {
      const api = createFakeApi();
      renderWithAuth(api, createMemorySessionStore(testSession), 60 * 60 * 1000);
      await screen.findByText(`logado como ${testUser.name}`);
      expect(api.refreshSession).toHaveBeenCalledTimes(1);

      fireEvent(document, new Event('visibilitychange'));
      expect(api.refreshSession).toHaveBeenCalledTimes(1);

      const now = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 60 * 1000);
      await act(async () => {
        fireEvent(document, new Event('visibilitychange'));
      });

      expect(api.refreshSession).toHaveBeenCalledTimes(2);
    });

    it('stops renewing after logout', async () => {
      const user = userEvent.setup();
      const api = createFakeApi();
      renderWithAuth(api, createMemorySessionStore(testSession), 30);
      await screen.findByText(`logado como ${testUser.name}`);

      await user.click(screen.getByRole('button', { name: 'sair' }));
      const callsAtLogout = vi.mocked(api.refreshSession).mock.calls.length;
      await new Promise((resolve) => setTimeout(resolve, 120));

      expect(api.refreshSession).toHaveBeenCalledTimes(callsAtLogout);
    });
  });

  it('throws a clear error when used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuth())).toThrow('useAuth deve ser usado dentro de <AuthProvider>.');
  });
});
