import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { emptyProgram, isEmptyProgram, type Program, type Statement } from '../ast';
import { AppHeader } from '../components/AppHeader';
import { BlocklyEditor } from '../components/BlocklyEditor';
import { CodePanel } from '../components/CodePanel';
import { SimulatorPanel } from '../components/SimulatorPanel';
import { useAuth } from '../context/useAuth';
import { codeGenerator, type CodeGenerator } from '../generators';
import { validateProgram } from '../validation';
import { useApiErrorMessage } from '../hooks/useApiErrorMessage';
import { projectPath, ROUTES } from '../routes';
import { apiClient, type ApiClient, type Project, type WorkspaceState } from '../services/api';

export const DEFAULT_PROJECT_NAME = 'Meu projeto';
export const PROJECT_NAME_MAX_LENGTH = 100;
export const UNSAVED_CHANGES_MESSAGE =
  'Você tem alterações não salvas. Deseja sair mesmo assim?';

interface EditorPageProps {
  generator?: CodeGenerator;
  api?: ApiClient;
}

interface EditorLocationState {
  createdProject?: Project;
}

export function EditorPage({ generator = codeGenerator, api = apiClient }: EditorPageProps) {
  const { projectId } = useParams();
  const location = useLocation();

  if (!projectId) {
    return <ProjectEditor key="new" project={null} generator={generator} api={api} />;
  }

  const created = (location.state as EditorLocationState | null)?.createdProject;
  return (
    <ProjectLoader
      key={projectId}
      projectId={projectId}
      preloaded={created?.id === projectId ? created : undefined}
      generator={generator}
      api={api}
    />
  );
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; project: Project }
  | { status: 'error'; message: string };

interface ProjectLoaderProps {
  projectId: string;
  preloaded?: Project;
  generator: CodeGenerator;
  api: ApiClient;
}

function ProjectLoader({ projectId, preloaded, generator, api }: ProjectLoaderProps) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const errorMessage = useApiErrorMessage();
  const [initialPreloaded] = useState(preloaded);
  const [state, setState] = useState<LoadState>(() =>
    initialPreloaded ? { status: 'ready', project: initialPreloaded } : { status: 'loading' },
  );
  const needsFetch = !initialPreloaded;

  useEffect(() => {
    if (initialPreloaded) navigate(location.pathname, { replace: true, state: null });
  }, [initialPreloaded, navigate, location.pathname]);

  useEffect(() => {
    if (!needsFetch) return;
    let active = true;

    api
      .getProject(token ?? '', projectId)
      .then((project) => {
        if (active) setState({ status: 'ready', project });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: errorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [api, token, projectId, needsFetch, errorMessage]);

  if (state.status === 'ready') {
    return (
      <ProjectEditor
        project={state.project}
        justCreated={Boolean(initialPreloaded)}
        generator={generator}
        api={api}
      />
    );
  }

  return (
    <div className="editor-page">
      <AppHeader />
      <main className="page-message">
        {state.status === 'loading' ? (
          <p role="status">Carregando projeto...</p>
        ) : (
          <>
            <p role="alert">{state.message}</p>
            <Link className="button button--primary" to={ROUTES.projects}>
              Voltar para Meus projetos
            </Link>
          </>
        )}
      </main>
    </div>
  );
}

type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'error'; message: string };

interface ProjectEditorProps {
  project: Project | null;
  justCreated?: boolean;
  generator: CodeGenerator;
  api: ApiClient;
}

function ProjectEditor({ project, justCreated = false, generator, api }: ProjectEditorProps) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const errorMessage = useApiErrorMessage();

  const [program, setProgram] = useState<Program>(emptyProgram);
  const [activeStatement, setActiveStatement] = useState<Statement | null>(null);
  const validation = useMemo(() => validateProgram(program), [program]);
  const code = useMemo(
    () => (validation.valid ? generator.generate(program) : ''),
    [generator, program, validation],
  );
  const issueMessages = useMemo(
    () => validation.issues.map((issue) => issue.message),
    [validation],
  );

  const [name, setName] = useState(project?.name ?? DEFAULT_PROJECT_NAME);
  const [savedName, setSavedName] = useState(project?.name ?? null);
  const [workspaceJson, setWorkspaceJson] = useState<string | null>(null);
  const [savedWorkspaceJson, setSavedWorkspaceJson] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(
    justCreated ? { kind: 'saved' } : { kind: 'idle' },
  );

  const latestWorkspaceRef = useRef<WorkspaceState>(project?.workspace ?? {});
  const awaitingBaselineRef = useRef(project !== null);

  const isNew = project === null;
  const isDirty =
    isNew ||
    name.trim() !== savedName ||
    (workspaceJson !== null && workspaceJson !== savedWorkspaceJson);
  const isSaving = saveStatus.kind === 'saving';

  const handleWorkspaceChange = useCallback((state: WorkspaceState) => {
    const json = JSON.stringify(state);
    latestWorkspaceRef.current = state;
    setWorkspaceJson(json);
    if (awaitingBaselineRef.current) {
      awaitingBaselineRef.current = false;
      setSavedWorkspaceJson(json);
    }
  }, []);

  const handleLoadError = useCallback(() => {
    setSaveStatus({
      kind: 'error',
      message: 'Não foi possível abrir todos os blocos deste projeto.',
    });
  }, []);

  const handleSave = useCallback(async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setSaveStatus({ kind: 'error', message: 'Dê um nome ao projeto antes de salvar.' });
      return;
    }

    const workspace = latestWorkspaceRef.current;
    setSaveStatus({ kind: 'saving' });

    try {
      if (isNew) {
        const created = await api.createProject(token ?? '', { name: trimmedName, workspace });
        const state: EditorLocationState = { createdProject: created };
        navigate(projectPath(created.id), { replace: true, state });
        return;
      }

      const updated = await api.updateProject(token ?? '', project.id, {
        name: trimmedName,
        workspace,
      });
      setName(updated.name);
      setSavedName(updated.name);
      setSavedWorkspaceJson(JSON.stringify(workspace));
      setSaveStatus({ kind: 'saved' });
    } catch (error) {
      setSaveStatus({ kind: 'error', message: errorMessage(error) });
    }
  }, [api, errorMessage, isNew, name, navigate, project, token]);

  const canSave = !isSaving && isDirty;

  const saveShortcutRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveShortcutRef.current = () => {
      if (canSave) void handleSave();
    };
  }, [canSave, handleSave]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveShortcutRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const hasUnsavedWork = isNew ? !isEmptyProgram(program) : isDirty;
  useEffect(() => {
    if (!hasUnsavedWork) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedWork]);

  function handleLeave(event: MouseEvent<HTMLAnchorElement>) {
    if (hasUnsavedWork && !window.confirm(UNSAVED_CHANGES_MESSAGE)) {
      event.preventDefault();
    }
  }

  return (
    <div className="editor-page">
      <AppHeader />
      <div className="editor-toolbar">
        <Link className="button" to={ROUTES.projects} onClick={handleLeave}>
          ← Meus projetos
        </Link>
        <label className="visually-hidden" htmlFor="project-name">
          Nome do projeto
        </label>
        <input
          id="project-name"
          className="editor-toolbar__name"
          value={name}
          maxLength={PROJECT_NAME_MAX_LENGTH}
          onChange={(event) => {
            setName(event.target.value);
            if (saveStatus.kind !== 'saving') setSaveStatus({ kind: 'idle' });
          }}
        />
        <button
          type="button"
          className="button button--primary"
          onClick={() => void handleSave()}
          disabled={!canSave}
        >
          {isSaving ? 'Salvando...' : 'Salvar'}
        </button>
        <SaveStatusText status={saveStatus} isNew={isNew} isDirty={isDirty} />
      </div>
      <main className="editor-layout">
        <section className="editor-layout__blocks" aria-label="Editor de blocos">
          <BlocklyEditor
            initialState={project?.workspace}
            onProgramChange={setProgram}
            onWorkspaceChange={handleWorkspaceChange}
            onLoadError={handleLoadError}
            issues={validation.issues}
            highlightedStatement={activeStatement}
          />
        </section>
        <aside className="editor-layout__code">
          <SimulatorPanel
            program={program}
            canRun={validation.valid && !isEmptyProgram(program)}
            isEmpty={isEmptyProgram(program)}
            onActiveStatementChange={setActiveStatement}
          />
          <CodePanel
            code={code}
            language={generator.language}
            isEmpty={isEmptyProgram(program)}
            issues={issueMessages}
          />
        </aside>
      </main>
    </div>
  );
}

interface SaveStatusTextProps {
  status: SaveStatus;
  isNew: boolean;
  isDirty: boolean;
}

function SaveStatusText({ status, isNew, isDirty }: SaveStatusTextProps) {
  if (status.kind === 'error') {
    return (
      <span className="editor-toolbar__status editor-toolbar__status--error" role="alert">
        {status.message}
      </span>
    );
  }

  let text: string;
  if (status.kind === 'saving') text = 'Salvando...';
  else if (isNew) text = 'Projeto ainda não salvo';
  else if (isDirty) text = 'Alterações não salvas';
  else text = status.kind === 'saved' ? 'Projeto salvo ✓' : 'Tudo salvo ✓';

  return (
    <span className="editor-toolbar__status" role="status">
      {text}
    </span>
  );
}
