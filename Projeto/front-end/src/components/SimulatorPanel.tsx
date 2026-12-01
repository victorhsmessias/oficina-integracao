import { useEffect, useState } from 'react';
import type { Program, Statement } from '../ast';
import {
  DEFAULT_WORLD,
  MAX_SIMULATION_STEPS,
  simulate,
  type Heading,
  type Position,
  type RobotState,
  type SimulationResult,
  type World,
} from '../simulator';

const SPEEDS = {
  devagar: 900,
  normal: 500,
  rapido: 200,
} as const;

type Speed = keyof typeof SPEEDS;

const SPEED_LABELS: Record<Speed, string> = {
  devagar: 'Devagar',
  normal: 'Normal',
  rapido: 'Rápido',
};

const HEADING_LABELS: Record<Heading, string> = {
  north: 'para cima',
  east: 'para a direita',
  south: 'para baixo',
  west: 'para a esquerda',
};

const CELL = 40;

interface SimulatorPanelProps {
  program: Program;
  canRun: boolean;
  isEmpty: boolean;
  world?: World;
  speeds?: Record<Speed, number>;
  onActiveStatementChange?(statement: Statement | null): void;
}

interface Run {
  program: Program;
  result: SimulationResult;
  stepIndex: number;
  playing: boolean;
}

export function SimulatorPanel({
  program,
  canRun,
  isEmpty,
  world = DEFAULT_WORLD,
  speeds = SPEEDS,
  onActiveStatementChange,
}: SimulatorPanelProps) {
  const [storedRun, setRun] = useState<Run | null>(null);
  const [speed, setSpeed] = useState<Speed>('normal');

  const run = storedRun && storedRun.program === program && canRun ? storedRun : null;
  const step = run && run.stepIndex >= 0 ? run.result.steps[run.stepIndex] : null;
  const robot: RobotState = step?.robot ?? world.start;
  const finished = run !== null && run.stepIndex === run.result.steps.length - 1;
  const playing = run?.playing ?? false;
  const activeStatement = playing && step ? step.statement : null;

  useEffect(() => {
    onActiveStatementChange?.(activeStatement);
  }, [activeStatement, onActiveStatementChange]);

  useEffect(() => {
    if (!run?.playing) return;
    const timer = setTimeout(() => {
      setRun((current) => {
        if (!current) return current;
        const next = current.stepIndex + 1;
        const last = current.result.steps.length - 1;
        return { ...current, stepIndex: Math.min(next, last), playing: next < last };
      });
    }, speeds[speed]);
    return () => clearTimeout(timer);
  }, [run, speed, speeds]);

  function handleRun() {
    if (run && !finished) {
      setRun({ ...run, playing: true });
      return;
    }
    const result = simulate(program, world);
    setRun({ program, result, stepIndex: -1, playing: result.steps.length > 0 });
  }

  function handleStop() {
    if (run) setRun({ ...run, playing: false });
  }

  function handleReset() {
    setRun(null);
  }

  const status = statusMessage({ run, finished, canRun, isEmpty });
  const transitionMs = Math.min(speeds[speed] * 0.8, 400);

  return (
    <section className="simulator" aria-labelledby="simulator-title">
      <header className="simulator__header">
        <h2 id="simulator-title">Robô</h2>
        <div className="simulator__controls">
          <button
            type="button"
            className="button button--primary"
            onClick={handleRun}
            disabled={!canRun || playing}
          >
            ▶ Executar
          </button>
          <button type="button" className="button" onClick={handleStop} disabled={!playing}>
            ■ Parar
          </button>
          <button type="button" className="button" onClick={handleReset} disabled={!run}>
            ↺ Reiniciar
          </button>
          <label className="simulator__speed">
            <span className="visually-hidden">Velocidade</span>
            <select value={speed} onChange={(event) => setSpeed(event.target.value as Speed)}>
              {(Object.keys(SPEEDS) as Speed[]).map((key) => (
                <option key={key} value={key}>
                  {SPEED_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <div className="simulator__stage">
        <svg
          className="simulator__map"
          viewBox={`0 0 ${world.width * CELL} ${world.height * CELL}`}
          role="img"
          aria-label={`Mapa do robô. O robô está na coluna ${robot.position.x + 1}, linha ${
            robot.position.y + 1
          }, virado ${HEADING_LABELS[robot.heading]}.`}
        >
          <Grid world={world} />
          {world.goal && <Goal position={world.goal} />}
          {world.obstacles.map((obstacle) => (
            <Rock key={`${obstacle.x}-${obstacle.y}`} position={obstacle} />
          ))}
          {step?.kind === 'blocked' && step.blockedAt && <Bump position={step.blockedAt} world={world} />}
          <Robot robot={robot} transitionMs={transitionMs} bumped={step?.kind === 'blocked'} />
        </svg>
      </div>

      <p
        className={`simulator__status simulator__status--${statusTone(run, finished)}`}
        aria-live="polite"
        data-testid="simulator-status"
      >
        {status}
      </p>
    </section>
  );
}

function statusMessage({
  run,
  finished,
  canRun,
  isEmpty,
}: {
  run: Run | null;
  finished: boolean;
  canRun: boolean;
  isEmpty: boolean;
}): string {
  if (isEmpty) return 'Monte um programa para o robô executar.';
  if (!canRun) return 'Arrume os blocos para o robô poder executar.';
  if (!run) return 'Clique em Executar para ver o robô andar até a estrela.';

  const total = run.result.steps.length;
  if (!finished) {
    const current = Math.max(run.stepIndex + 1, 0);
    return run.playing
      ? `Executando... passo ${current} de ${total}.`
      : `Pausado no passo ${current} de ${total}.`;
  }

  switch (run.result.outcome) {
    case 'collision':
      return 'Opa! O robô bateu em um obstáculo.';
    case 'outOfBounds':
      return 'Opa! O robô tentou sair do mapa.';
    case 'stepLimit':
      return `O programa é longo demais: o robô parou depois de ${MAX_SIMULATION_STEPS} passos.`;
    case 'completed':
      return run.result.reachedGoal
        ? 'Chegou na estrela! Muito bem! ⭐'
        : 'Programa concluído, mas o robô ainda não chegou na estrela.';
  }
}

function statusTone(run: Run | null, finished: boolean): 'neutral' | 'success' | 'error' {
  if (!run || !finished) return 'neutral';
  if (run.result.outcome === 'completed') return run.result.reachedGoal ? 'success' : 'neutral';
  return 'error';
}

function Grid({ world }: { world: World }) {
  const cells = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      cells.push(
        <rect
          key={`${x}-${y}`}
          x={x * CELL}
          y={y * CELL}
          width={CELL}
          height={CELL}
          className={(x + y) % 2 === 0 ? 'simulator__cell' : 'simulator__cell simulator__cell--alt'}
        />,
      );
    }
  }
  return <g>{cells}</g>;
}

function Goal({ position }: { position: Position }) {
  const cx = position.x * CELL + CELL / 2;
  const cy = position.y * CELL + CELL / 2;
  const points = Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? 15 : 6.5;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    return `${cx + radius * Math.cos(angle)},${cy + radius * Math.sin(angle)}`;
  }).join(' ');
  return <polygon className="simulator__goal" points={points} data-testid="simulator-goal" />;
}

function Rock({ position }: { position: Position }) {
  const x = position.x * CELL;
  const y = position.y * CELL;
  return (
    <g className="simulator__rock" data-testid="simulator-obstacle">
      <path
        d={`M${x + 6} ${y + 30} L${x + 10} ${y + 14} L${x + 20} ${y + 7} L${x + 31} ${y + 11} L${
          x + 35
        } ${y + 25} L${x + 30} ${y + 34} L${x + 12} ${y + 35} Z`}
      />
      <path className="simulator__rock-shine" d={`M${x + 13} ${y + 16} L${x + 20} ${y + 11}`} />
    </g>
  );
}

function Bump({ position, world }: { position: Position; world: World }) {
  const x = Math.min(Math.max(position.x, -0.5), world.width - 0.5) * CELL;
  const y = Math.min(Math.max(position.y, -0.5), world.height - 0.5) * CELL;
  return <rect className="simulator__bump" x={x} y={y} width={CELL} height={CELL} rx={8} />;
}

function Robot({
  robot,
  transitionMs,
  bumped,
}: {
  robot: RobotState;
  transitionMs: number;
  bumped: boolean;
}) {
  const cx = robot.position.x * CELL + CELL / 2;
  const cy = robot.position.y * CELL + CELL / 2;

  return (
    <g
      className="simulator__robot-position"
      style={{ transform: `translate(${cx}px, ${cy}px)`, transitionDuration: `${transitionMs}ms` }}
      data-testid="simulator-robot"
      data-x={robot.position.x}
      data-y={robot.position.y}
      data-heading={robot.heading}
    >
      <g
        className={bumped ? 'simulator__robot simulator__robot--bumped' : 'simulator__robot'}
        style={{ transform: `rotate(${robot.rotation}deg)`, transitionDuration: `${transitionMs}ms` }}
      >
        <rect className="simulator__robot-wheel" x={-15} y={-9} width={5} height={18} rx={2} />
        <rect className="simulator__robot-wheel" x={10} y={-9} width={5} height={18} rx={2} />
        <rect className="simulator__robot-body" x={-11} y={-12} width={22} height={24} rx={6} />
        <path className="simulator__robot-nose" d="M-5 -12 L0 -18 L5 -12 Z" />
        <circle className="simulator__robot-eye" cx={-4.5} cy={-4} r={2.6} />
        <circle className="simulator__robot-eye" cx={4.5} cy={-4} r={2.6} />
        <rect className="simulator__robot-mouth" x={-5} y={4} width={10} height={2.5} rx={1.2} />
      </g>
    </g>
  );
}
