import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../../components/ProtectedRoute';
import { AuthProvider } from '../../context/AuthProvider';
import { ProjectsPage } from '../../pages/ProjectsPage';
import { ApiError, type ApiClient, type ProjectSummary } from '../../services/api';
import type { SessionStore } from '../../services/sessionStorage';
import { createFakeApi, createMemorySessionStore, testSession } from '../helpers';

const PROJECTS: ProjectSummary[] = [
  { id: 'p1', name: 'Labirinto', updatedAt: '2026-11-02T15:30:00.000Z' },
  { id: 'p2', name: 'Quadrado', updatedAt: '2026-11-01T09:00:00.000Z' },
];

function renderPage(api: ApiClient, sessionStore: SessionStore = createMemorySessionStore(testSession)) {
  render(
    <AuthProvider api={api} sessionStore={sessionStore}>
      <MemoryRouter initialEntries={['/projetos']}>
        <Routes>
          <Route
            path="/projetos"
            element={
              <ProtectedRoute>
                <ProjectsPage api={api} />
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<p>Página de login</p>} />
          <Route path="/editor" element={<p>Editor: novo projeto</p>} />
          <Route path="/editor/:projectId" element={<p>Editor: projeto aberto</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe('ProjectsPage', () => {
  it('lists the user projects with their last update', async () => {
    const api = createFakeApi({ listProjects: vi.fn(async () => PROJECTS) });
    renderPage(api);

    expect(await screen.findByText('Carregando projetos...')).toBeInTheDocument();

    const list = await screen.findByRole('list', { name: 'Projetos salvos' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Labirinto');
    expect(items[0]).toHaveTextContent(/Atualizado em \d{2}\/\d{2}\/\d{4}/);
    expect(api.listProjects).toHaveBeenCalledTimes(1);
    expect(api.listProjects).toHaveBeenCalledWith(testSession.token);
  });

  it('shows a friendly message when there are no projects', async () => {
    renderPage(createFakeApi());

    expect(await screen.findByText(/ainda não tem projetos salvos/i)).toBeInTheDocument();
  });

  it('opens a project from the list', async () => {
    const user = userEvent.setup();
    renderPage(createFakeApi({ listProjects: vi.fn(async () => PROJECTS) }));

    await user.click(await screen.findByRole('link', { name: 'Abrir Labirinto' }));

    expect(screen.getByText('Editor: projeto aberto')).toBeInTheDocument();
  });

  it('starts a new project', async () => {
    const user = userEvent.setup();
    renderPage(createFakeApi());

    await user.click(await screen.findByRole('link', { name: '+ Novo projeto' }));

    expect(screen.getByText('Editor: novo projeto')).toBeInTheDocument();
  });

  it('asks for confirmation before deleting and removes the project', async () => {
    const user = userEvent.setup();
    const api = createFakeApi({ listProjects: vi.fn(async () => PROJECTS) });
    renderPage(api);

    await user.click(await screen.findByRole('button', { name: 'Excluir Labirinto' }));
    expect(api.deleteProject).not.toHaveBeenCalled();
    expect(screen.getByText('Excluir este projeto?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirmar exclusão de Labirinto' }));

    expect(api.deleteProject).toHaveBeenCalledWith(testSession.token, 'p1');
    expect(screen.queryByText('Labirinto')).not.toBeInTheDocument();
    expect(screen.getByText('Quadrado')).toBeInTheDocument();
  });

  it('cancels a deletion', async () => {
    const user = userEvent.setup();
    const api = createFakeApi({ listProjects: vi.fn(async () => PROJECTS) });
    renderPage(api);

    await user.click(await screen.findByRole('button', { name: 'Excluir Quadrado' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(api.deleteProject).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Excluir Quadrado' })).toBeInTheDocument();
  });

  it('keeps the project and shows an error when deletion fails', async () => {
    const user = userEvent.setup();
    const api = createFakeApi({
      listProjects: vi.fn(async () => PROJECTS),
      deleteProject: vi.fn(async () => {
        throw new ApiError(500, 'Erro interno do servidor');
      }),
    });
    renderPage(api);

    await user.click(await screen.findByRole('button', { name: 'Excluir Labirinto' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar exclusão de Labirinto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível excluir "Labirinto": Erro interno do servidor',
    );
    expect(screen.getByText('Labirinto')).toBeInTheDocument();
  });

  it('shows an error and retries loading the list', async () => {
    const user = userEvent.setup();
    const listProjects = vi
      .fn<ApiClient['listProjects']>()
      .mockRejectedValueOnce(new ApiError(0, 'Não foi possível conectar ao servidor.'))
      .mockResolvedValueOnce(PROJECTS);
    renderPage(createFakeApi({ listProjects }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível conectar ao servidor.',
    );

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Labirinto')).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledTimes(2);
  });

  it('uses a generic message for unexpected errors', async () => {
    renderPage(
      createFakeApi({
        listProjects: vi.fn(async () => {
          throw new Error('boom');
        }),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente novamente.');
  });

  it('ends the session and goes to login when the server answers 401', async () => {
    const store = createMemorySessionStore(testSession);
    const api = createFakeApi({
      listProjects: vi.fn(async () => {
        throw new ApiError(401, 'Token inválido');
      }),
    });
    renderPage(api, store);

    expect(await screen.findByText('Página de login')).toBeInTheDocument();
    expect(store.clear).toHaveBeenCalled();
  });
});
