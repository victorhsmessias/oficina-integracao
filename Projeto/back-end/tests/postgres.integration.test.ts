import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaDatabaseHealthChecker } from '../src/infra/database/prisma-database-health-checker.js';
import { PrismaProjectRepository } from '../src/infra/database/prisma-project-repository.js';
import { PrismaUserRepository } from '../src/infra/database/prisma-user-repository.js';
import { createPrismaClient } from '../src/infra/database/prisma.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integrationSuite = describe.skipIf(!databaseUrl);

integrationSuite('integração com PostgreSQL real', () => {
  const prisma = createPrismaClient(databaseUrl!);
  const users = new PrismaUserRepository(prisma);
  const projects = new PrismaProjectRepository(prisma);
  const userIds: string[] = [];

  async function createUser(name: string) {
    const googleId = `integration-${randomUUID()}`;
    const user = await users.upsertGoogleUser({
      googleId,
      email: `${googleId}@example.test`,
      name
    });
    userIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    try {
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it('consulta a disponibilidade do banco', async () => {
    await expect(new PrismaDatabaseHealthChecker(prisma).check()).resolves.toBeUndefined();
  });

  it('persiste usuário Google e executa o ciclo completo de projetos', async () => {
    const user = await createUser('Usuário de integração');

    const created = await projects.create(user.id, {
      name: 'Projeto PostgreSQL',
      workspace: { blocks: { languageVersion: 0, blocks: [] } },
      schemaVersion: 1
    });
    expect(created.workspace).toEqual({ blocks: { languageVersion: 0, blocks: [] } });

    await expect(projects.listByUser(user.id)).resolves.toHaveLength(1);
    await expect(projects.findOwnedById(randomUUID(), created.id)).resolves.toBeNull();

    const updated = await projects.updateOwnedById(user.id, created.id, {
      name: 'Projeto atualizado'
    });
    expect(updated?.name).toBe('Projeto atualizado');

    await expect(projects.deleteOwnedById(user.id, created.id)).resolves.toBe(true);
    await expect(projects.findOwnedById(user.id, created.id)).resolves.toBeNull();
  });

  it('impede outro usuário de listar, ler, editar ou excluir o projeto', async () => {
    const owner = await createUser('Dono do projeto');
    const otherUser = await createUser('Outro usuário');
    const created = await projects.create(owner.id, {
      name: 'Projeto do dono',
      workspace: { blocks: { languageVersion: 0, blocks: [] } },
      schemaVersion: 1
    });

    await expect(projects.listByUser(otherUser.id)).resolves.toEqual([]);
    await expect(projects.findOwnedById(otherUser.id, created.id)).resolves.toBeNull();
    await expect(
      projects.updateOwnedById(otherUser.id, created.id, { name: 'invadido' })
    ).resolves.toBeNull();
    await expect(projects.deleteOwnedById(otherUser.id, created.id)).resolves.toBe(false);

    await expect(projects.findOwnedById(owner.id, created.id)).resolves.toEqual(created);
  });
});
