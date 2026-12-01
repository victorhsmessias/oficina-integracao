import type { Statement } from '../ast/types';

export type Heading = 'north' | 'east' | 'south' | 'west';

export interface Position {
  x: number;
  y: number;
}

export interface RobotState {
  position: Position;
  heading: Heading;
  rotation: number;
}

export interface World {
  width: number;
  height: number;
  obstacles: readonly Position[];
  goal: Position | null;
  start: RobotState;
}

export type StepKind = 'move' | 'turn' | 'blocked';

export interface SimulationStep {
  kind: StepKind;
  statement: Statement;
  robot: RobotState;
  blockedAt?: Position;
}

export type SimulationOutcome = 'completed' | 'collision' | 'outOfBounds' | 'stepLimit';

export interface SimulationResult {
  steps: SimulationStep[];
  outcome: SimulationOutcome;
  finalRobot: RobotState;
  reachedGoal: boolean;
}
