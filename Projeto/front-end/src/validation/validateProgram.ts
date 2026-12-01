import type { Condition, If, Program, Repeat, Statement } from '../ast/types';
import { CONDITION_OPTIONS, REPEAT_MAX_TIMES, REPEAT_MIN_TIMES } from '../blocks/blockTypes';

export type ValidationIssueCode =
  | 'emptyRepeat'
  | 'invalidRepeatTimes'
  | 'missingCondition'
  | 'emptyThen'
  | 'emptyElse';

export interface ValidationIssue {
  code: ValidationIssueCode;
  message: string;
  statement: Statement;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

const CONDITION_LABELS = new Map(CONDITION_OPTIONS.map(([label, sensor]) => [sensor, label]));

export function validateProgram(program: Program): ValidationResult {
  const issues: ValidationIssue[] = [];
  checkStatements(program.body, issues);
  return { valid: issues.length === 0, issues };
}

function checkStatements(statements: readonly Statement[], issues: ValidationIssue[]): void {
  for (const statement of statements) {
    if (statement.type === 'repeat') checkRepeat(statement, issues);
    else if (statement.type === 'if') checkIf(statement, issues);
  }
}

function checkRepeat(statement: Repeat, issues: ValidationIssue[]): void {
  const validTimes = statement.times >= REPEAT_MIN_TIMES && statement.times <= REPEAT_MAX_TIMES;

  if (!validTimes) {
    issues.push({
      code: 'invalidRepeatTimes',
      message: `O bloco "Repetir" precisa de um número de vezes entre ${REPEAT_MIN_TIMES} e ${REPEAT_MAX_TIMES}.`,
      statement,
    });
  }

  if (statement.body.length === 0) {
    const title = validTimes ? `Repetir ${statement.times} vezes` : 'Repetir';
    issues.push({
      code: 'emptyRepeat',
      message: `O bloco "${title}" está vazio. Coloque blocos dentro dele.`,
      statement,
    });
  }

  checkStatements(statement.body, issues);
}

function checkIf(statement: If, issues: ValidationIssue[]): void {
  const title = ifTitle(statement.condition);

  if (!statement.condition) {
    issues.push({
      code: 'missingCondition',
      message: 'O bloco "Se" está sem condição. Escolha uma condição na lista do bloco.',
      statement,
    });
  }

  if (statement.thenBody.length === 0) {
    issues.push({
      code: 'emptyThen',
      message: `O bloco "${title} então" está vazio. Coloque blocos dentro dele.`,
      statement,
    });
  }
  checkStatements(statement.thenBody, issues);

  if (statement.elseBody) {
    if (statement.elseBody.length === 0) {
      issues.push({
        code: 'emptyElse',
        message: `A parte "senão" do bloco "${title}" está vazia. Coloque blocos nela ou use o bloco "Se" simples.`,
        statement,
      });
    }
    checkStatements(statement.elseBody, issues);
  }
}

function ifTitle(condition: Condition | null): string {
  const label = condition ? CONDITION_LABELS.get(condition.sensor) : undefined;
  return label ? `Se ${label}` : 'Se';
}
