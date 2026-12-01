import { beforeEach, describe, expect, it } from 'vitest';
import { createMockApi } from '../../services/mockApi';
import type { ApiClient, AuthSession } from '../../services/api';

const base64Url = (value: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const googleToken = (email: string) =>
  `${base64Url('{"alg":"RS256"}')}.${base64Url(JSON.stringify({ sub: email, email }))}.sig`;

const workspace = { blocks: { languageVersion: 0, blocks: [{ type: 'robot_move_forward' }] } };

describe('mockApi – projects', () => {
  let api: ApiClient;
  let clock: number;
  let session: AuthSession;
  let nextId: number;

  beforeEach(async () => {
    clock = Date.parse('2026-11-01T10:00:00.000Z');
    nextId = 0;
    api = createMockApi(
      window.localStorage,
      () => new Date((clock += 60_000)),
      () => `id-${++nextId}`,
    );
    session = await api.loginWithGoogle(googleToken('ana@example.com'));
  });

  it('creates a project and reopens it identical', async () => {
    const created = await api.createProject(session.token, { name: '  Labirinto  ', workspace });

    expect(created).toMatchObject({ id: 'id-1', name: 'Labirinto', workspace });
    expect(created.createdAt).toBe(created.updatedAt);
    await expect(api.getProject(session.token, created.id)).resolves.toEqual(created);
  });

  it('lists summaries with the most recently updated first', async () => {
    const first = await api.createProject(session.token, { name: 'Primeiro', workspace });
    const second = await api.createProject(session.token, { name: 'Segundo', workspace });
    await api.updateProject(session.token, first.id, { name: 'Primeiro (editado)' });

    const list = await api.listProjects(session.token);

    expect(list.map((p) => p.name)).toEqual(['Primeiro (editado)', 'Segundo']);
    expect(list[1]).toEqual({ id: second.id, name: 'Segundo', updatedAt: second.updatedAt });
  });

  it('updates only the fields sent', async () => {
    const created = await api.createProject(session.token, { name: 'Original', workspace });
    const newWorkspace = { blocks: { languageVersion: 0, blocks: [] } };

    const renamed = await api.updateProject(session.token, created.id, { name: 'Novo nome' });
    expect(renamed).toMatchObject({ name: 'Novo nome', workspace });

    const changed = await api.updateProject(session.token, created.id, { workspace: newWorkspace });
    expect(changed).toMatchObject({ name: 'Novo nome', workspace: newWorkspace });
    expect(changed.updatedAt > created.updatedAt).toBe(true);
  });

  it('deletes a project', async () => {
    const created = await api.createProject(session.token, { name: 'Apagar', workspace });

    await api.deleteProject(session.token, created.id);

    await expect(api.listProjects(session.token)).resolves.toEqual([]);
    await expect(api.getProject(session.token, created.id)).rejects.toMatchObject({ status: 404 });
  });

  it('keeps each user projects private', async () => {
    const created = await api.createProject(session.token, { name: 'Da Ana', workspace });
    const other = await api.loginWithGoogle(googleToken('bruno@example.com'));

    await expect(api.listProjects(other.token)).resolves.toEqual([]);
    await expect(api.getProject(other.token, created.id)).rejects.toMatchObject({ status: 404 });
    await expect(api.updateProject(other.token, created.id, { name: 'x' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(api.deleteProject(other.token, created.id)).rejects.toMatchObject({ status: 404 });
  });

  it('validates the project name', async () => {
    await expect(api.createProject(session.token, { name: '   ', workspace })).rejects.toMatchObject(
      { status: 400 },
    );
    await expect(
      api.createProject(session.token, { name: 'a'.repeat(101), workspace }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('requires a valid session', async () => {
    await expect(api.listProjects('invalid')).rejects.toMatchObject({ status: 401 });
    await expect(api.createProject('invalid', { name: 'x', workspace })).rejects.toMatchObject({
      status: 401,
    });
  });

  it('ignores corrupted stored data', async () => {
    window.localStorage.setItem(`ellp.mock.projects.${session.user.id}`, '{not json');
    await expect(api.listProjects(session.token)).resolves.toEqual([]);

    window.localStorage.setItem(`ellp.mock.projects.${session.user.id}`, '{"a":1}');
    await expect(api.listProjects(session.token)).resolves.toEqual([]);
  });
});
