import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingScreen } from './components/LoadingScreen';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { ROUTES } from './routes';

const EditorPage = lazy(() =>
  import('./pages/EditorPage').then((module) => ({ default: module.EditorPage })),
);

const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((module) => ({ default: module.ProjectsPage })),
);

function Protected({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <Suspense fallback={<LoadingScreen />}>{children}</Suspense>
    </ProtectedRoute>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      <Route
        path={ROUTES.projects}
        element={
          <Protected>
            <ProjectsPage />
          </Protected>
        }
      />
      <Route
        path={ROUTES.editor}
        element={
          <Protected>
            <EditorPage />
          </Protected>
        }
      />
      <Route
        path={ROUTES.project}
        element={
          <Protected>
            <EditorPage />
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to={ROUTES.projects} replace />} />
    </Routes>
  );
}
