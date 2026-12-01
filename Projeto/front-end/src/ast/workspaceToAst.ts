import type * as Blockly from 'blockly/core';
import {
  BlockType,
  IF_CONDITION_FIELD,
  IF_ELSE_INPUT,
  IF_THEN_INPUT,
  MOVE_BLOCK_DIRECTIONS,
  REPEAT_BODY_INPUT,
  REPEAT_TIMES_FIELD,
} from '../blocks/blockTypes';
import { isSensor, type If, type Program, type Repeat, type Statement } from './types';

export type StatementSources = ReadonlyMap<Statement, string>;

export interface AstWithSources {
  program: Program;
  sources: StatementSources;
}

export function workspaceToAst(workspace: Blockly.Workspace): Program {
  return workspaceToAstWithSources(workspace).program;
}

export function workspaceToAstWithSources(workspace: Blockly.Workspace): AstWithSources {
  const sources = new Map<Statement, string>();
  const body = workspace
    .getTopBlocks(true)
    .flatMap((topBlock) => stackToStatements(topBlock, sources));

  return { program: { type: 'program', body }, sources };
}

function stackToStatements(
  firstBlock: Blockly.Block | null,
  sources: Map<Statement, string>,
): Statement[] {
  const statements: Statement[] = [];

  for (let block = firstBlock; block; block = block.getNextBlock()) {
    if (!isActive(block)) continue;

    const statement = blockToStatement(block, sources);
    if (statement) {
      sources.set(statement, block.id);
      statements.push(statement);
    }
  }

  return statements;
}

function isActive(block: Blockly.Block): boolean {
  return block.isEnabled() && !block.isInsertionMarker();
}

function blockToStatement(block: Blockly.Block, sources: Map<Statement, string>): Statement | null {
  const direction = MOVE_BLOCK_DIRECTIONS[block.type];
  if (direction) return { type: 'move', direction };

  if (block.type === BlockType.Repeat) return repeatBlockToStatement(block, sources);
  if (block.type === BlockType.If || block.type === BlockType.IfElse) {
    return ifBlockToStatement(block, sources);
  }

  return null;
}

function repeatBlockToStatement(block: Blockly.Block, sources: Map<Statement, string>): Repeat {
  return {
    type: 'repeat',
    times: parseTimes(block.getFieldValue(REPEAT_TIMES_FIELD)),
    body: stackToStatements(block.getInputTargetBlock(REPEAT_BODY_INPUT), sources),
  };
}

function ifBlockToStatement(block: Blockly.Block, sources: Map<Statement, string>): If {
  const sensor: unknown = block.getFieldValue(IF_CONDITION_FIELD);

  const statement: If = {
    type: 'if',
    condition: isSensor(sensor) ? { type: 'sensor', sensor } : null,
    thenBody: stackToStatements(block.getInputTargetBlock(IF_THEN_INPUT), sources),
  };

  if (block.type === BlockType.IfElse) {
    statement.elseBody = stackToStatements(block.getInputTargetBlock(IF_ELSE_INPUT), sources);
  }

  return statement;
}

function parseTimes(value: unknown): number {
  const times = Math.floor(Number(value));
  return Number.isFinite(times) && times > 0 ? times : 0;
}
