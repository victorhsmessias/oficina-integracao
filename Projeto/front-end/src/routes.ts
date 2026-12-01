export const ROUTES = {
  login: '/login',
  projects: '/projetos',
  editor: '/editor',
  project: '/editor/:projectId',
} as const;

export const projectPath = (projectId: string): string =>
  `${ROUTES.editor}/${encodeURIComponent(projectId)}`;
