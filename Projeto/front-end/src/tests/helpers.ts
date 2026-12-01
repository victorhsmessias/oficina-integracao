import { vi } from 'vitest';
import type { ApiClient, AuthSession, Project, User } from '../services/api';
import type { SessionStore } from '../services/sessionStorage';

export const testUser: User = { id: 'u1', name: 'Ana Souza', email: 'ana@example.com' };

export const testSession: AuthSession = { token: 'valid-token', user: testUser };

export const testProject: Project = {
  id: 'p1',
  name: 'Robô no labirinto',
  workspace: { blocks: { languageVersion: 0, blocks: [] } },
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-02T15:30:00.000Z',
};

export function createFakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    loginWithGoogle: vi.fn(async () => testSession),
    refreshSession: vi.fn(async () => testSession),
    getCurrentUser: vi.fn(async () => testUser),
    logout: vi.fn(async () => {}),
    listProjects: vi.fn(async () => []),
    getProject: vi.fn(async () => testProject),
    createProject: vi.fn(async () => testProject),
    updateProject: vi.fn(async () => testProject),
    deleteProject: vi.fn(async () => {}),
    ...overrides,
  };
}

export function createMemorySessionStore(initial: AuthSession | null = null): SessionStore {
  let stored = initial;
  return {
    load: vi.fn(() => stored),
    save: vi.fn((session: AuthSession) => {
      stored = session;
    }),
    clear: vi.fn(() => {
      stored = null;
    }),
  };
}
