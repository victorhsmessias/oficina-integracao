import type { Heading, Position, RobotState, World } from './types';

export const HEADINGS: readonly Heading[] = ['north', 'east', 'south', 'west'];

const OFFSETS: Record<Heading, Position> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

export const HEADING_DEGREES: Record<Heading, number> = {
  north: 0,
  east: 90,
  south: 180,
  west: 270,
};

export function turnHeading(heading: Heading, quarterTurns: number): Heading {
  const index = HEADINGS.indexOf(heading);
  return HEADINGS[(((index + quarterTurns) % 4) + 4) % 4];
}

export function translate(position: Position, heading: Heading, distance = 1): Position {
  const offset = OFFSETS[heading];
  return { x: position.x + offset.x * distance, y: position.y + offset.y * distance };
}

export function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y;
}

export function isInside(world: World, position: Position): boolean {
  return position.x >= 0 && position.y >= 0 && position.x < world.width && position.y < world.height;
}

export function hasObstacle(world: World, position: Position): boolean {
  return world.obstacles.some((obstacle) => samePosition(obstacle, position));
}

export function isBlocked(world: World, position: Position): boolean {
  return !isInside(world, position) || hasObstacle(world, position);
}

export function initialRobot(heading: Heading, position: Position): RobotState {
  return { position, heading, rotation: HEADING_DEGREES[heading] };
}

export const DEFAULT_WORLD: World = {
  width: 8,
  height: 8,
  start: initialRobot('east', { x: 0, y: 7 }),
  goal: { x: 7, y: 0 },
  obstacles: [
    { x: 3, y: 7 },
    { x: 3, y: 6 },
    { x: 6, y: 6 },
    { x: 1, y: 4 },
    { x: 4, y: 4 },
    { x: 5, y: 4 },
    { x: 6, y: 2 },
    { x: 2, y: 1 },
    { x: 3, y: 1 },
  ],
};
