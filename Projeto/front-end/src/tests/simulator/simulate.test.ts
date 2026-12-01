import { describe, expect, it } from 'vitest';
import type { Direction, If, Program, Sensor, Statement } from '../../ast';
import {
  DEFAULT_WORLD,
  initialRobot,
  isBlocked,
  simulate,
  turnHeading,
  type World,
} from '../../simulator';

const program = (...body: Statement[]): Program => ({ type: 'program', body });
const move = (direction: Direction): Statement => ({ type: 'move', direction });
const forward = () => move('forward');
const backward = () => move('backward');
const right = () => move('right');
const left = () => move('left');
const repeat = (times: number, ...body: Statement[]): Statement => ({ type: 'repeat', times, body });
const ifSensor = (sensor: Sensor, thenBody: Statement[], elseBody?: Statement[]): If => ({
  type: 'if',
  condition: { type: 'sensor', sensor },
  thenBody,
  ...(elseBody && { elseBody }),
});

const world = (overrides: Partial<World> = {}): World => ({
  width: 5,
  height: 5,
  obstacles: [],
  goal: null,
  start: initialRobot('north', { x: 2, y: 2 }),
  ...overrides,
});

describe('simulate', () => {
  it('moves forward and backward in the direction the robot faces', () => {
    const result = simulate(program(forward(), forward(), backward()), world());

    expect(result.steps.map((step) => step.robot.position)).toEqual([
      { x: 2, y: 1 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]);
    expect(result.outcome).toBe('completed');
    expect(result.finalRobot.heading).toBe('north');
  });

  it('turns right and left without leaving the cell', () => {
    const result = simulate(program(right(), forward(), left(), left(), forward()), world());

    expect(result.steps.map((step) => [step.kind, step.robot.heading])).toEqual([
      ['turn', 'east'],
      ['move', 'east'],
      ['turn', 'north'],
      ['turn', 'west'],
      ['move', 'west'],
    ]);
    expect(result.finalRobot.position).toEqual({ x: 2, y: 2 });
  });

  it('accumulates the rotation so the animation never spins the long way', () => {
    const result = simulate(program(left(), left(), left(), left(), left()), world());

    expect(result.steps.map((step) => step.robot.rotation)).toEqual([-90, -180, -270, -360, -450]);
    expect(result.finalRobot.heading).toBe('west');
  });

  it('stops when the robot hits an obstacle', () => {
    const result = simulate(
      program(forward(), forward(), right()),
      world({ obstacles: [{ x: 2, y: 0 }] }),
    );

    expect(result.outcome).toBe('collision');
    expect(result.steps).toHaveLength(2);
    expect(result.steps[1]).toMatchObject({ kind: 'blocked', blockedAt: { x: 2, y: 0 } });
    expect(result.finalRobot.position).toEqual({ x: 2, y: 1 });
  });

  it('stops when the robot tries to leave the map, also when walking backwards', () => {
    const result = simulate(program(backward(), backward(), backward()), world());

    expect(result.outcome).toBe('outOfBounds');
    expect(result.finalRobot.position).toEqual({ x: 2, y: 4 });
    expect(result.steps.at(-1)).toMatchObject({ kind: 'blocked', blockedAt: { x: 2, y: 5 } });
  });

  it('runs the repeat body the given number of times', () => {
    const result = simulate(program(repeat(2, forward(), right())), world());

    expect(result.steps).toHaveLength(4);
    expect(result.finalRobot).toMatchObject({ position: { x: 3, y: 1 }, heading: 'south' });
  });

  it.each([
    ['obstacleAhead', { x: 2, y: 1 }],
    ['obstacleRight', { x: 3, y: 2 }],
    ['obstacleLeft', { x: 1, y: 2 }],
  ] as const)('senses "%s" relative to where the robot faces', (sensor, obstacle) => {
    const sees = simulate(
      program(ifSensor(sensor, [right()], [left()])),
      world({ obstacles: [obstacle] }),
    );
    const doesNotSee = simulate(program(ifSensor(sensor, [right()], [left()])), world());

    expect(sees.finalRobot.heading).toBe('east');
    expect(doesNotSee.finalRobot.heading).toBe('west');
  });

  it('treats the edge of the map as an obstacle for the sensors', () => {
    const atEdge = world({ start: initialRobot('west', { x: 0, y: 2 }) });

    expect(simulate(program(ifSensor('obstacleAhead', [right()])), atEdge).finalRobot.heading).toBe(
      'north',
    );
  });

  it('does nothing for a false "if" without "else"', () => {
    const result = simulate(program(ifSensor('obstacleAhead', [forward()])), world());

    expect(result.steps).toEqual([]);
    expect(result.outcome).toBe('completed');
  });

  it('treats a missing condition as false', () => {
    const noCondition: If = { type: 'if', condition: null, thenBody: [forward()], elseBody: [right()] };

    expect(simulate(program(noCondition), world()).finalRobot.heading).toBe('east');
  });

  it('avoids obstacles with a loop and a condition', () => {
    const avoid = repeat(4, ifSensor('obstacleAhead', [right()], [forward()]));
    const result = simulate(program(avoid), world({ obstacles: [{ x: 2, y: 0 }] }));

    expect(result.outcome).toBe('completed');
    expect(result.finalRobot).toMatchObject({ position: { x: 4, y: 1 }, heading: 'east' });
  });

  it('stops very long programs at the step limit', () => {
    const result = simulate(program(repeat(99, repeat(99, right()))), world(), 50);

    expect(result.outcome).toBe('stepLimit');
    expect(result.steps).toHaveLength(50);
  });

  it('reports whether the robot finished on the goal', () => {
    const goalWorld = world({ goal: { x: 2, y: 0 } });

    expect(simulate(program(forward(), forward()), goalWorld).reachedGoal).toBe(true);
    expect(simulate(program(forward()), goalWorld).reachedGoal).toBe(false);
    expect(simulate(program(forward(), forward()), world()).reachedGoal).toBe(false);
  });

  it('links every step to the statement that produced it', () => {
    const turn = right();
    const loop = repeat(2, turn);
    const result = simulate(program(loop), world());

    expect(result.steps.map((step) => step.statement)).toEqual([turn, turn]);
    expect(result.steps[0].statement).toBe(turn);
  });
});

describe('default world', () => {
  it('has a reachable goal and a free starting cell', () => {
    expect(isBlocked(DEFAULT_WORLD, DEFAULT_WORLD.start.position)).toBe(false);
    expect(DEFAULT_WORLD.goal).not.toBeNull();
    expect(isBlocked(DEFAULT_WORLD, DEFAULT_WORLD.goal!)).toBe(false);
  });

  it('can be solved with blocks', () => {
    const solution = program(
      forward(),
      forward(),
      left(),
      repeat(5, forward()),
      right(),
      repeat(3, forward()),
      left(),
      repeat(2, forward()),
      right(),
      repeat(2, forward()),
    );

    const result = simulate(solution, DEFAULT_WORLD);

    expect(result.outcome).toBe('completed');
    expect(result.reachedGoal).toBe(true);
  });
});

describe('turnHeading', () => {
  it('wraps around in both directions', () => {
    expect(turnHeading('north', -1)).toBe('west');
    expect(turnHeading('west', 1)).toBe('north');
    expect(turnHeading('east', 6)).toBe('west');
  });
});
