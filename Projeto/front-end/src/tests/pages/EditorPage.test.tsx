import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Program } from '../../ast';
import { ProtectedRoute } from '../../components/ProtectedRoute';
import { AuthProvider } from '../../context/AuthProvider';
import type { CodeGenerator } from '../../generators';
import { EditorPage, UNSAVED_CHANGES_MESSAGE } from '../../pages/EditorPage';
import { ApiError, type ApiClient, type WorkspaceState } from '../../services/api';
import { createFakeApi, createMemorySessionStore, testProject, testSession } from '../helpers';

const SAMPLE_PROGRAM: Program = {
  type: 'program',
  body: [{ type: 'move', direction: 'forward' }],
};

const INCOMPLETE_PROGRAM: Program = {
  type: 'program',
  body: [{ type: 'repeat', times: 3, body: [] }],
};

const SAMPLE_WORKSPACE: WorkspaceState = {
  blocks: { languageVersion: 0, blocks: [{ type: 'robot_move_forward', x: 10, y: 10 }] },
};

interface FakeEditorProps {
  onProgramChange(program: Program): void;
  onWorkspaceChange?(state: WorkspaceState): void;
  initialState?: WorkspaceState;
  onLoadError?(error: unknown): void;
}

vi.mock('../../components/BlocklyEditor', () => ({
  BlocklyEditor: ({ onProgramChange, onWorkspaceChange, initialState, onLoadError }: FakeEditorProps) => {
    useEffect(() => {
      if (initialState) onWorkspaceChange?.(initialState);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div>
        <p data-testid="initial-state">{JSON.stringify(initialState ?? null)}</p>
        <button
          onClick={() => {
            onProgramChange(SAMPLE_PROGRAM);
            onWorkspaceChange?.(SAMPLE_WORKSPACE);
          }}
        >
          adicionar bloco
        </button>
        <button onClick={() => onProgramChange(INCOMPLETE_PROGRAM)}>adicionar repetir vazio</button>
        <button onClick={() => onLoadError?.(new Error('bloco desconhecido'))}>
          falhar carregamento
        </button>
      </div>
    );
  },
}));

const fakeGenerator: CodeGenerator = {
  language: 'Linguagem Teste',
  generate: vi.fn((program: Program) => `${program.body.length} comando(s)`),
};

async function renderEditor(path = '/editor', api: ApiClient = createFakeApi()) {
  const sessionStore = createMemorySessionStore(testSession);
  const editor = (
    <ProtectedRoute>
      <EditorPage generator={fakeGenerator} api={api} />
    </ProtectedRoute>
  );
  render(
    <AuthProvider api={api} sessionStore={sessionStore}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/editor" element={editor} />
          <Route path="/editor/:projectId" element={editor} />
          <Route path="/login" element={<p>Página de login</p>} />
          <Route path="/projetos" element={<p>Lista de projetos</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  await screen.findByText(`Olá, ${testSession.user.name}`);
  return { api, sessionStore };
}

const nameInput = () => screen.getByLabelText('Nome do projeto');
const saveButton = () => screen.getByRole('button', { name: /salvar|salvando/i });

describe('EditorPage – code generation', () => {
  it('starts with the empty program message', async () => {
    await renderEditor();

    expect(screen.getByRole('heading', { name: 'Código em Linguagem Teste' })).toBeInTheDocument();
    expect(screen.getByText(/arraste blocos/i)).toBeInTheDocument();
  });

  it('sends the AST emitted by the editor to the generator and shows the result', async () => {
    const user = userEvent.setup();
    await renderEditor();

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));

    expect(fakeGenerator.generate).toHaveBeenLastCalledWith(SAMPLE_PROGRAM);
    expect(screen.getByLabelText('Código Linguagem Teste gerado')).toHaveTextContent('1 comando(s)');
  });

  it('shows the problems of an incomplete program and does not generate code', async () => {
    const user = userEvent.setup();
    await renderEditor();
    vi.mocked(fakeGenerator.generate).mockClear();

    await user.click(screen.getByRole('button', { name: 'adicionar repetir vazio' }));

    expect(screen.getByLabelText('Problemas nos blocos')).toHaveTextContent(
      'O bloco "Repetir 3 vezes" está vazio. Coloque blocos dentro dele.',
    );
    expect(screen.queryByLabelText('Código Linguagem Teste gerado')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar código' })).toBeDisabled();
    expect(fakeGenerator.generate).not.toHaveBeenCalledWith(INCOMPLETE_PROGRAM);

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));

    expect(screen.queryByLabelText('Problemas nos blocos')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Código Linguagem Teste gerado')).toHaveTextContent('1 comando(s)');
  });

  it('lets the robot run only complete programs', async () => {
    const user = userEvent.setup();
    await renderEditor();
    const run = () => screen.getByRole('button', { name: '▶ Executar' });

    expect(run()).toBeDisabled();
    expect(screen.getByTestId('simulator-status')).toHaveTextContent('Monte um programa');

    await user.click(screen.getByRole('button', { name: 'adicionar repetir vazio' }));
    expect(run()).toBeDisabled();
    expect(screen.getByTestId('simulator-status')).toHaveTextContent('Arrume os blocos');

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    expect(run()).toBeEnabled();

    await user.click(run());
    await waitFor(() => expect(screen.getByTestId('simulator-robot')).toHaveAttribute('data-x', '1'), {
      timeout: 3000,
    });
  });

  it('shows the logged user in the header', async () => {
    await renderEditor();

    expect(await screen.findByText(`Olá, ${testSession.user.name}`)).toBeInTheDocument();
  });
});

describe('EditorPage – new project', () => {
  it('starts unsaved with a default name', async () => {
    await renderEditor();

    expect(nameInput()).toHaveValue('Meu projeto');
    expect(screen.getByRole('status')).toHaveTextContent('Projeto ainda não salvo');
    expect(saveButton()).toBeEnabled();
    expect(screen.getByTestId('initial-state')).toHaveTextContent('null');
  });

  it('creates the project and moves to its address without fetching it again', async () => {
    const user = userEvent.setup();
    const { api } = await renderEditor();

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    await user.clear(nameInput());
    await user.type(nameInput(), '  Labirinto  ');
    await user.click(saveButton());

    expect(api.createProject).toHaveBeenCalledWith(testSession.token, {
      name: 'Labirinto',
      workspace: SAMPLE_WORKSPACE,
    });
    expect(await screen.findByText('Projeto salvo ✓')).toBeInTheDocument();
    expect(nameInput()).toHaveValue(testProject.name);
    expect(screen.getByTestId('initial-state')).toHaveTextContent(
      JSON.stringify(testProject.workspace),
    );
    expect(api.getProject).not.toHaveBeenCalled();
  });

  it('does not save without a name', async () => {
    const user = userEvent.setup();
    const { api } = await renderEditor();

    await user.clear(nameInput());
    await user.click(saveButton());

    expect(screen.getByRole('alert')).toHaveTextContent('Dê um nome ao projeto antes de salvar.');
    expect(api.createProject).not.toHaveBeenCalled();
  });

  it('shows the server error when creation fails', async () => {
    const user = userEvent.setup();
    await renderEditor(
      '/editor',
      createFakeApi({
        createProject: vi.fn(async () => {
          throw new ApiError(413, 'Corpo da requisição excede o limite de 256 KB');
        }),
      }),
    );

    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('excede o limite de 256 KB');
    expect(saveButton()).toBeEnabled();
  });
});

describe('EditorPage – existing project', () => {
  it('shows a loading message while fetching the project', async () => {
    await renderEditor('/editor/p1', createFakeApi({ getProject: vi.fn<ApiClient['getProject']>(() => new Promise(() => {})) }));

    expect(screen.getByRole('status')).toHaveTextContent('Carregando projeto...');
  });

  it('loads the project and shows it as saved', async () => {
    const { api } = await renderEditor('/editor/p1');

    expect(await screen.findByText('Tudo salvo ✓')).toBeInTheDocument();
    expect(api.getProject).toHaveBeenCalledWith(testSession.token, 'p1');
    expect(nameInput()).toHaveValue(testProject.name);
    expect(screen.getByTestId('initial-state')).toHaveTextContent(
      JSON.stringify(testProject.workspace),
    );
    expect(saveButton()).toBeDisabled();
  });

  it('saves block changes', async () => {
    const user = userEvent.setup();
    const { api } = await renderEditor('/editor/p1');
    await screen.findByText('Tudo salvo ✓');

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    expect(screen.getByRole('status')).toHaveTextContent('Alterações não salvas');

    await user.click(saveButton());

    expect(api.updateProject).toHaveBeenCalledWith(testSession.token, 'p1', {
      name: testProject.name,
      workspace: SAMPLE_WORKSPACE,
    });
    expect(await screen.findByText('Projeto salvo ✓')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('renames the project', async () => {
    const user = userEvent.setup();
    const api = createFakeApi({
      updateProject: vi.fn(async (_token, _id, input) => ({ ...testProject, name: input.name! })),
    });
    await renderEditor('/editor/p1', api);
    await screen.findByText('Tudo salvo ✓');

    await user.clear(nameInput());
    await user.type(nameInput(), 'Novo nome');
    expect(screen.getByRole('status')).toHaveTextContent('Alterações não salvas');
    await user.click(saveButton());

    expect(api.updateProject).toHaveBeenCalledWith(testSession.token, 'p1', {
      name: 'Novo nome',
      workspace: testProject.workspace,
    });
    expect(await screen.findByText('Projeto salvo ✓')).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Novo nome');
  });

  it('keeps the changes pending when saving fails', async () => {
    const user = userEvent.setup();
    await renderEditor(
      '/editor/p1',
      createFakeApi({
        updateProject: vi.fn(async () => {
          throw new ApiError(0, 'Não foi possível conectar ao servidor.');
        }),
      }),
    );
    await screen.findByText('Tudo salvo ✓');

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    await user.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível conectar ao servidor.',
    );
    expect(saveButton()).toBeEnabled();
  });

  it('saves with Ctrl+S', async () => {
    const user = userEvent.setup();
    const { api } = await renderEditor('/editor/p1');
    await screen.findByText('Tudo salvo ✓');

    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    expect(api.updateProject).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    await act(async () => {
      fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    });

    expect(api.updateProject).toHaveBeenCalledTimes(1);
  });

  it('shows "not found" for a project that does not exist or belongs to someone else', async () => {
    const user = userEvent.setup();
    await renderEditor(
      '/editor/outro',
      createFakeApi({
        getProject: vi.fn(async () => {
          throw new ApiError(404, 'Projeto não encontrado');
        }),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Projeto não encontrado.');

    await user.click(screen.getByRole('link', { name: 'Voltar para Meus projetos' }));
    expect(screen.getByText('Lista de projetos')).toBeInTheDocument();
  });

  it('warns when the saved blocks cannot be loaded', async () => {
    const user = userEvent.setup();
    await renderEditor('/editor/p1');
    await screen.findByText('Tudo salvo ✓');

    await user.click(screen.getByRole('button', { name: 'falhar carregamento' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível abrir todos os blocos deste projeto.',
    );
  });
});

describe('EditorPage – leaving with unsaved changes', () => {
  it('goes back to the project list directly when everything is saved', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm');
    await renderEditor('/editor/p1');
    await screen.findByText('Tudo salvo ✓');

    await user.click(screen.getByRole('link', { name: '← Meus projetos' }));

    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText('Lista de projetos')).toBeInTheDocument();
  });

  it('asks before leaving and stays when the user cancels', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await renderEditor();

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    await user.click(screen.getByRole('link', { name: '← Meus projetos' }));

    expect(confirm).toHaveBeenCalledWith(UNSAVED_CHANGES_MESSAGE);
    expect(screen.queryByText('Lista de projetos')).not.toBeInTheDocument();
  });

  it('leaves when the user confirms', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await renderEditor();

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));
    await user.click(screen.getByRole('link', { name: '← Meus projetos' }));

    expect(screen.getByText('Lista de projetos')).toBeInTheDocument();
  });

  it('blocks closing the tab only while there is unsaved work', async () => {
    const user = userEvent.setup();
    await renderEditor();

    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);

    await user.click(screen.getByRole('button', { name: 'adicionar bloco' }));

    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(true);
  });
});
