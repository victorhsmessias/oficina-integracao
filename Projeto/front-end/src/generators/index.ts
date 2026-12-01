import type { CodeGenerator } from './CodeGenerator';
import { portugolGenerator } from './portugolGenerator';

export type { CodeGenerator } from './CodeGenerator';

export const codeGenerator: CodeGenerator = portugolGenerator;
