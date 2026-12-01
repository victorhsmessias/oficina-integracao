import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { useAuth } from '../context/useAuth';
import { useApiErrorMessage } from '../hooks/useApiErrorMessage';
import { projectPath, ROUTES } from '../routes';
import { apiClient, type ApiClient, type ProjectSummary } from '../services/api';

interface ProjectsPageProps {
  api?: ApiClient;
}

type ListState =
  | { status: 'loading' }
  | { status: 'ready'; projects: ProjectSummary[] }
  | { status: 'error'; message: string };

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatUpdatedAt(isoDate: string): string {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date);
}

export function ProjectsPage({ api = apiClient }: ProjectsPageProps) {
  const { token } = useAuth();
  const errorMessage = useApiErrorMessage();
  const [listState, setListState] = useState<ListState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    api
      .listProjects(token ?? '')
      .then((projects) => {
        if (active) setListState({ status: 'ready', projects });
      })
      .catch((error: unknown) => {
        if (active) setListState({ status: 'error', message: errorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [api, token, errorMessage, reloadKey]);

  function handleRetry() {
    setListState({ status: 'loading' });
    setReloadKey((key) => key + 1);
  }

  async function handleDelete(project: ProjectSummary) {
    setDeletingId(project.id);
    setActionError(null);
    try {
      await api.deleteProject(token ?? '', project.id);
      setListState((current) =>
        current.status === 'ready'
          ? { status: 'ready', projects: current.projects.filter((p) => p.id !== project.id) }
          : current,
      );
    } catch (error) {
      setActionError(`Não foi possível excluir "${project.name}": ${errorMessage(error)}`);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  }

  return (
    <div className="projects-page">
      <AppHeader />
      <main className="projects-page__content">
        <div className="projects-page__title">
          <h1>Meus projetos</h1>
          <Link className="button button--primary" to={ROUTES.editor}>
            + Novo projeto
          </Link>
        </div>

        {actionError && (
          <p className="projects-page__error" role="alert">
            {actionError}
          </p>
        )}

        {listState.status === 'loading' && <p role="status">Carregando projetos...</p>}

        {listState.status === 'error' && (
          <div className="projects-page__message">
            <p role="alert">{listState.message}</p>
            <button type="button" className="button" onClick={handleRetry}>
              Tentar novamente
            </button>
          </div>
        )}

        {listState.status === 'ready' && listState.projects.length === 0 && (
          <p className="projects-page__message">
            Você ainda não tem projetos salvos. Clique em <strong>Novo projeto</strong> para
            começar! 🤖
          </p>
        )}

        {listState.status === 'ready' && listState.projects.length > 0 && (
          <ul className="project-list" aria-label="Projetos salvos">
            {listState.projects.map((project) => {
              const isConfirming = confirmingId === project.id;
              const isDeleting = deletingId === project.id;
              return (
                <li key={project.id} className="project-card">
                  <div className="project-card__info">
                    <Link className="project-card__name" to={projectPath(project.id)}>
                      {project.name}
                    </Link>
                    <span className="project-card__date">
                      Atualizado em {formatUpdatedAt(project.updatedAt)}
                    </span>
                  </div>
                  <div className="project-card__actions">
                    {isConfirming ? (
                      <>
                        <span className="project-card__confirm">Excluir este projeto?</span>
                        <button
                          type="button"
                          className="button button--danger"
                          onClick={() => void handleDelete(project)}
                          disabled={isDeleting}
                          aria-label={`Confirmar exclusão de ${project.name}`}
                        >
                          {isDeleting ? 'Excluindo...' : 'Sim, excluir'}
                        </button>
                        <button
                          type="button"
                          className="button"
                          onClick={() => setConfirmingId(null)}
                          disabled={isDeleting}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <Link
                          className="button"
                          to={projectPath(project.id)}
                          aria-label={`Abrir ${project.name}`}
                        >
                          Abrir
                        </Link>
                        <button
                          type="button"
                          className="button"
                          onClick={() => {
                            setActionError(null);
                            setConfirmingId(project.id);
                          }}
                          aria-label={`Excluir ${project.name}`}
                        >
                          Excluir
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
