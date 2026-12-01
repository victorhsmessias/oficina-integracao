import {
  ApiError,
  type ApiClient,
  type AuthSession,
  type Project,
  type ProjectSummary,
  type User,
} from './types';

const MOCK_TOKEN_PREFIX = 'mock.';

export const DEFAULT_MOCK_USER: User = {
  id: 'mock-user-1',
  name: 'Estudante Teste',
  email: 'estudante@ellp.dev',
};

interface GoogleIdTokenPayload {
  sub?: string;
  name?: string;
  email?: string;
  picture?: string;
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBase64Url(value: string): string {
  const binary = Array.from(new TextEncoder().encode(value), (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function userFromGoogleToken(idToken: string): User | null {
  const payload = idToken.split('.')[1];
  if (!payload) return null;

  try {
    const claims = JSON.parse(decodeBase64Url(payload)) as GoogleIdTokenPayload;
    if (!claims.email) return null;
    return {
      id: claims.sub ?? claims.email,
      name: claims.name ?? claims.email,
      email: claims.email,
      avatarUrl: claims.picture,
    };
  } catch {
    return null;
  }
}

function createMockToken(user: User): string {
  return MOCK_TOKEN_PREFIX + encodeBase64Url(JSON.stringify(user));
}

function userFromMockToken(token: string): User | null {
  if (!token.startsWith(MOCK_TOKEN_PREFIX)) return null;
  try {
    return JSON.parse(decodeBase64Url(token.slice(MOCK_TOKEN_PREFIX.length))) as User;
  } catch {
    return null;
  }
}

const PROJECTS_KEY_PREFIX = 'ellp.mock.projects.';
const PROJECT_NAME_MAX_LENGTH = 100;

function requireUser(token: string): User {
  const user = userFromMockToken(token);
  if (!user) throw new ApiError(401, 'Sessão inválida ou expirada.');
  return user;
}

function validateName(name: string | undefined): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) throw new ApiError(400, 'name não pode ser vazio');
  if (trimmed.length > PROJECT_NAME_MAX_LENGTH) {
    throw new ApiError(400, `name deve ter no máximo ${PROJECT_NAME_MAX_LENGTH} caracteres`);
  }
  return trimmed;
}

const notFound = () => new ApiError(404, 'Projeto não encontrado');

const toSummary = ({ id, name, updatedAt }: Project): ProjectSummary => ({ id, name, updatedAt });

export function createMockApi(
  storage: Storage = window.localStorage,
  now: () => Date = () => new Date(),
  newId: () => string = () => crypto.randomUUID(),
): ApiClient {
  function loadProjects(user: User): Project[] {
    try {
      const raw = storage.getItem(PROJECTS_KEY_PREFIX + user.id);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as Project[]) : [];
    } catch {
      return [];
    }
  }

  function saveProjects(user: User, projects: Project[]): void {
    storage.setItem(PROJECTS_KEY_PREFIX + user.id, JSON.stringify(projects));
  }

  return {
    async loginWithGoogle(idToken: string): Promise<AuthSession> {
      if (!idToken) throw new ApiError(400, 'Token do Google ausente.');
      const user = userFromGoogleToken(idToken) ?? DEFAULT_MOCK_USER;
      return { token: createMockToken(user), user };
    },

    async refreshSession(token: string): Promise<AuthSession> {
      const user = requireUser(token);
      return { token: createMockToken(user), user };
    },

    async getCurrentUser(token: string): Promise<User> {
      return requireUser(token);
    },

    async logout(): Promise<void> {},

    async listProjects(token) {
      const projects = loadProjects(requireUser(token));
      return projects
        .map(toSummary)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async getProject(token, id) {
      const project = loadProjects(requireUser(token)).find((item) => item.id === id);
      if (!project) throw notFound();
      return project;
    },

    async createProject(token, input) {
      const user = requireUser(token);
      const timestamp = now().toISOString();
      const project: Project = {
        id: newId(),
        name: validateName(input.name),
        workspace: input.workspace,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      saveProjects(user, [...loadProjects(user), project]);
      return project;
    },

    async updateProject(token, id, input) {
      const user = requireUser(token);
      const projects = loadProjects(user);
      const index = projects.findIndex((item) => item.id === id);
      if (index < 0) throw notFound();

      const updated: Project = {
        ...projects[index],
        ...(input.name !== undefined && { name: validateName(input.name) }),
        ...(input.workspace !== undefined && { workspace: input.workspace }),
        updatedAt: now().toISOString(),
      };
      projects[index] = updated;
      saveProjects(user, projects);
      return updated;
    },

    async deleteProject(token, id) {
      const user = requireUser(token);
      const projects = loadProjects(user);
      const remaining = projects.filter((item) => item.id !== id);
      if (remaining.length === projects.length) throw notFound();
      saveProjects(user, remaining);
    },
  };
}

export const mockApi: ApiClient = createMockApi();
