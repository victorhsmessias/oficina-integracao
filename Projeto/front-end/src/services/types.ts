export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

export interface AuthSession {
  token: string;
  user: User;
}

export type WorkspaceState = Record<string, unknown>;

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
}

export interface Project extends ProjectSummary {
  workspace: WorkspaceState;
  createdAt: string;
}

export interface CreateProjectInput {
  name: string;
  workspace: WorkspaceState;
}

export type UpdateProjectInput = Partial<CreateProjectInput>;

export interface ApiClient {
  loginWithGoogle(idToken: string): Promise<AuthSession>;
  refreshSession(token: string): Promise<AuthSession>;
  getCurrentUser(token: string): Promise<User>;
  logout(token: string): Promise<void>;

  listProjects(token: string): Promise<ProjectSummary[]>;
  getProject(token: string, id: string): Promise<Project>;
  createProject(token: string, input: CreateProjectInput): Promise<Project>;
  updateProject(token: string, id: string, input: UpdateProjectInput): Promise<Project>;
  deleteProject(token: string, id: string): Promise<void>;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}
