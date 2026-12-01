import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { workspaceToAst } from '../../ast';
import { BlockType, registerBlocks } from '../../blocks';
import { codeGenerator } from '../../generators';

const PROGRAM_STATE = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: BlockType.MoveForward,
        x: 20,
        y: 30,
        next: {
          block: {
            type: BlockType.Repeat,
            fields: { TIMES: 4 },
            inputs: {
              DO: {
                block: {
                  type: BlockType.IfElse,
                  fields: { CONDITION: 'obstacleAhead' },
                  inputs: {
                    THEN: { block: { type: BlockType.TurnRight } },
                    ELSE: { block: { type: BlockType.MoveForward } },
                  },
                },
              },
            },
            next: { block: { type: BlockType.TurnLeft } },
          },
        },
      },
    ],
  },
};

describe('workspace persistence (salvar e reabrir projeto)', () => {
  const workspaces: Blockly.Workspace[] = [];

  const newWorkspace = () => {
    const workspace = new Blockly.Workspace();
    workspaces.push(workspace);
    return workspace;
  };

  beforeAll(() => registerBlocks());

  afterEach(() => {
    workspaces.splice(0).forEach((workspace) => workspace.dispose());
  });

  it('reopens a saved project with the same blocks and the same generated code', () => {
    const original = newWorkspace();
    Blockly.serialization.workspaces.load(PROGRAM_STATE, original);

    const saved = Blockly.serialization.workspaces.save(original);
    const fromServer: unknown = JSON.parse(JSON.stringify(saved));

    const reopened = newWorkspace();
    Blockly.serialization.workspaces.load(fromServer as typeof saved, reopened);

    expect(workspaceToAst(reopened)).toEqual(workspaceToAst(original));
    expect(codeGenerator.generate(workspaceToAst(reopened))).toBe(
      codeGenerator.generate(workspaceToAst(original)),
    );
    expect(Blockly.serialization.workspaces.save(reopened)).toEqual(saved);
  });

  it('keeps the block positions', () => {
    const original = newWorkspace();
    Blockly.serialization.workspaces.load(PROGRAM_STATE, original);

    const reopened = newWorkspace();
    Blockly.serialization.workspaces.load(
      Blockly.serialization.workspaces.save(original),
      reopened,
    );

    const [block] = reopened.getTopBlocks(false);
    expect(block.getRelativeToSurfaceXY()).toMatchObject({ x: 20, y: 30 });
  });

  it('saves an empty workspace as a plain JSON object accepted by the API', () => {
    const saved = Blockly.serialization.workspaces.save(newWorkspace());
    const body: unknown = JSON.parse(JSON.stringify({ workspace: saved }));
    const { workspace } = body as { workspace: unknown };

    expect(typeof workspace).toBe('object');
    expect(workspace).not.toBeNull();
    expect(Array.isArray(workspace)).toBe(false);
    expect(Object.getPrototypeOf(workspace)).toBe(Object.prototype);
  });
});
