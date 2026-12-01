import { describe, expect, it } from 'vitest';
import type { If, Program, Repeat, Statement } from '../../ast';
import { validateProgram, warningsByBlockId } from '../../validation';

const program = (...body: Statement[]): Program => ({ type: 'program', body });
const forward: Statement = { type: 'move', direction: 'forward' };
const right: Statement = { type: 'move', direction: 'right' };
const repeat = (times: number, ...body: Statement[]): Repeat => ({ type: 'repeat', times, body });
const ifThen = (...thenBody: Statement[]): If => ({
  type: 'if',
  condition: { type: 'sensor', sensor: 'obstacleAhead' },
  thenBody,
});
const ifElse = (thenBody: Statement[], elseBody: Statement[]): If => ({
  ...ifThen(...thenBody),
  elseBody,
});

const codes = (p: Program) => validateProgram(p).issues.map((issue) => issue.code);

describe('validateProgram', () => {
  it('accepts a complete program', () => {
    const result = validateProgram(
      program(forward, repeat(3, right, ifElse([forward], [right])), ifThen(forward)),
    );

    expect(result).toEqual({ valid: true, issues: [] });
  });

  it('accepts an empty program (the editor shows its own message)', () => {
    expect(validateProgram(program())).toEqual({ valid: true, issues: [] });
  });

  it('rejects an empty "repeat" block', () => {
    const empty = repeat(3);
    const result = validateProgram(program(forward, empty));

    expect(result.valid).toBe(false);
    expect(result.issues).toEqual([
      {
        code: 'emptyRepeat',
        message: 'O bloco "Repetir 3 vezes" está vazio. Coloque blocos dentro dele.',
        statement: empty,
      },
    ]);
  });

  it.each([0, -1, 100])('rejects a "repeat" block with %i times', (times) => {
    const result = validateProgram(program(repeat(times, forward)));

    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'invalidRepeatTimes',
        message: 'O bloco "Repetir" precisa de um número de vezes entre 1 e 99.',
      }),
    ]);
  });

  it('reports both problems of an empty repeat with an invalid count', () => {
    const result = validateProgram(program(repeat(0)));

    expect(result.issues.map((issue) => issue.message)).toEqual([
      'O bloco "Repetir" precisa de um número de vezes entre 1 e 99.',
      'O bloco "Repetir" está vazio. Coloque blocos dentro dele.',
    ]);
  });

  it('rejects an empty "if" block naming its condition', () => {
    const empty = ifThen();
    const result = validateProgram(program(empty));

    expect(result.issues).toEqual([
      {
        code: 'emptyThen',
        message: 'O bloco "Se há obstáculo à frente então" está vazio. Coloque blocos dentro dele.',
        statement: empty,
      },
    ]);
  });

  it('rejects an "if" block without a condition', () => {
    const noCondition: If = { type: 'if', condition: null, thenBody: [forward] };
    const result = validateProgram(program(noCondition));

    expect(result.issues).toEqual([
      {
        code: 'missingCondition',
        message: 'O bloco "Se" está sem condição. Escolha uma condição na lista do bloco.',
        statement: noCondition,
      },
    ]);
  });

  it('names an "if" without condition and without blocks just "Se"', () => {
    const result = validateProgram(program({ type: 'if', condition: null, thenBody: [] }));

    expect(result.issues.map((issue) => issue.message)).toEqual([
      'O bloco "Se" está sem condição. Escolha uma condição na lista do bloco.',
      'O bloco "Se então" está vazio. Coloque blocos dentro dele.',
    ]);
  });

  it('rejects an empty "else" branch', () => {
    const statement: If = {
      type: 'if',
      condition: { type: 'sensor', sensor: 'obstacleLeft' },
      thenBody: [forward],
      elseBody: [],
    };
    const result = validateProgram(program(statement));

    expect(result.issues).toEqual([
      {
        code: 'emptyElse',
        message:
          'A parte "senão" do bloco "Se há obstáculo à esquerda" está vazia. Coloque blocos nela ou use o bloco "Se" simples.',
        statement,
      },
    ]);
  });

  it('rejects an "if / else" with both branches empty', () => {
    expect(codes(program(ifElse([], [])))).toEqual(['emptyThen', 'emptyElse']);
  });

  it('finds problems nested inside other blocks, in reading order', () => {
    const p = program(
      repeat(2, ifElse([repeat(4)], [forward])),
      ifThen(forward, ifThen()),
      repeat(3, ifElse([right], [])),
    );

    expect(codes(p)).toEqual(['emptyRepeat', 'emptyThen', 'emptyElse']);
  });
});

describe('warningsByBlockId', () => {
  it('groups the messages by the block that caused them', () => {
    const emptyLoop = repeat(0);
    const emptyIf = ifElse([], []);
    const sources = new Map<Statement, string>([
      [emptyLoop, 'block-loop'],
      [emptyIf, 'block-if'],
    ]);

    const warnings = warningsByBlockId(validateProgram(program(emptyLoop, emptyIf)).issues, sources);

    expect([...warnings.keys()]).toEqual(['block-loop', 'block-if']);
    expect(warnings.get('block-if')).toBe(
      [
        'O bloco "Se há obstáculo à frente então" está vazio. Coloque blocos dentro dele.',
        'A parte "senão" do bloco "Se há obstáculo à frente" está vazia. Coloque blocos nela ou use o bloco "Se" simples.',
      ].join('\n'),
    );
  });

  it('ignores issues whose block is unknown', () => {
    const issues = validateProgram(program(repeat(3))).issues;

    expect(warningsByBlockId(issues, new Map()).size).toBe(0);
  });
});
