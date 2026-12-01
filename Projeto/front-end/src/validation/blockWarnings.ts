import type { StatementSources } from '../ast';
import type { ValidationIssue } from './validateProgram';

export function warningsByBlockId(
  issues: readonly ValidationIssue[],
  sources: StatementSources,
): Map<string, string> {
  const messages = new Map<string, string[]>();

  for (const issue of issues) {
    const blockId = sources.get(issue.statement);
    if (!blockId) continue;
    messages.set(blockId, [...(messages.get(blockId) ?? []), issue.message]);
  }

  return new Map([...messages].map(([blockId, texts]) => [blockId, texts.join('\n')]));
}
