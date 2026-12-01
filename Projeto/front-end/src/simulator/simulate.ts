import type { Condition, Direction, Program, Statement } from '../ast/types';
import type { Heading, RobotState, SimulationResult, SimulationStep, World } from './types';
import { isBlocked, isInside, samePosition, translate, turnHeading } from './world';

export const MAX_SIMULATION_STEPS = 500;

class StopSimulation extends Error {
  constructor(readonly outcome: 'collision' | 'outOfBounds' | 'stepLimit') {
    super(outcome);
  }
}

const SENSOR_TURNS: Record<Condition['sensor'], number> = {
  obstacleAhead: 0,
  obstacleRight: 1,
  obstacleLeft: -1,
};

export function simulate(
  program: Program,
  world: World,
  maxSteps: number = MAX_SIMULATION_STEPS,
): SimulationResult {
  const steps: SimulationStep[] = [];
  let robot: RobotState = world.start;

  const record = (step: SimulationStep) => {
    if (steps.length >= maxSteps) throw new StopSimulation('stepLimit');
    steps.push(step);
  };

  const senses = (condition: Condition | null): boolean => {
    if (!condition) return false;
    const direction: Heading = turnHeading(robot.heading, SENSOR_TURNS[condition.sensor]);
    return isBlocked(world, translate(robot.position, direction));
  };

  const move = (statement: Statement, direction: Direction) => {
    if (direction === 'right' || direction === 'left') {
      const quarter = direction === 'right' ? 1 : -1;
      robot = {
        position: robot.position,
        heading: turnHeading(robot.heading, quarter),
        rotation: robot.rotation + quarter * 90,
      };
      record({ kind: 'turn', statement, robot });
      return;
    }

    const target = translate(robot.position, robot.heading, direction === 'forward' ? 1 : -1);
    if (isBlocked(world, target)) {
      record({ kind: 'blocked', statement, robot, blockedAt: target });
      throw new StopSimulation(isInside(world, target) ? 'collision' : 'outOfBounds');
    }

    robot = { ...robot, position: target };
    record({ kind: 'move', statement, robot });
  };

  const run = (statements: readonly Statement[]) => {
    for (const statement of statements) {
      if (statement.type === 'move') {
        move(statement, statement.direction);
      } else if (statement.type === 'repeat') {
        for (let i = 0; i < statement.times; i++) run(statement.body);
      } else if (senses(statement.condition)) {
        run(statement.thenBody);
      } else if (statement.elseBody) {
        run(statement.elseBody);
      }
    }
  };

  let outcome: SimulationResult['outcome'] = 'completed';
  try {
    run(program.body);
  } catch (error) {
    if (!(error instanceof StopSimulation)) throw error;
    outcome = error.outcome;
  }

  return {
    steps,
    outcome,
    finalRobot: robot,
    reachedGoal: world.goal !== null && samePosition(robot.position, world.goal),
  };
}
