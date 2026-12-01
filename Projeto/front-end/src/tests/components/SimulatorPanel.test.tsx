import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Program, Statement } from '../../ast';
import { SimulatorPanel } from '../../components/SimulatorPanel';
import { initialRobot, type World } from '../../simulator';

const FAST = { devagar: 15, normal: 10, rapido: 5 };
const SLOW = { devagar: 400, normal: 300, rapido: 200 };

const forward: Statement = { type: 'move', direction: 'forward' };
const program = (...body: Statement[]): Program => ({ type: 'program', body });

const corridor: World = {
  width: 3,
  height: 1,
  obstacles: [],
  goal: { x: 2, y: 0 },
  start: initialRobot('east', { x: 0, y: 0 }),
};

const status = () => screen.getByTestId('simulator-status');
const robot = () => screen.getByTestId('simulator-robot');
const button = (name: RegExp) => screen.getByRole('button', { name });

describe('SimulatorPanel', () => {
  it('asks for blocks when the program is empty', () => {
    render(<SimulatorPanel program={program()} canRun={false} isEmpty />);

    expect(status()).toHaveTextContent('Monte um programa para o robô executar.');
    expect(button(/executar/i)).toBeDisabled();
  });

  it('asks to fix the blocks when the program is invalid', () => {
    render(<SimulatorPanel program={program(forward)} canRun={false} isEmpty={false} />);

    expect(status()).toHaveTextContent('Arrume os blocos para o robô poder executar.');
    expect(button(/executar/i)).toBeDisabled();
  });

  it('draws the default map with the robot at the start, obstacles and the goal', () => {
    render(<SimulatorPanel program={program(forward)} canRun isEmpty={false} />);

    expect(status()).toHaveTextContent('Clique em Executar');
    expect(robot()).toHaveAttribute('data-x', '0');
    expect(robot()).toHaveAttribute('data-y', '7');
    expect(screen.getAllByTestId('simulator-obstacle')).toHaveLength(9);
    expect(screen.getByTestId('simulator-goal')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /coluna 1, linha 8, virado para a direita/ })).toBeInTheDocument();
  });

  it('runs the program step by step until the goal and highlights each statement', async () => {
    const user = userEvent.setup();
    const onActive = vi.fn();
    const first: Statement = { type: 'move', direction: 'forward' };
    const second: Statement = { type: 'move', direction: 'forward' };
    render(
      <SimulatorPanel
        program={program(first, second)}
        canRun
        isEmpty={false}
        world={corridor}
        speeds={FAST}
        onActiveStatementChange={onActive}
      />,
    );

    await user.click(button(/executar/i));

    await waitFor(() => expect(status()).toHaveTextContent('Chegou na estrela! Muito bem!'));
    expect(robot()).toHaveAttribute('data-x', '2');
    expect(onActive).toHaveBeenCalledWith(first);
    expect(onActive).toHaveBeenLastCalledWith(null);
    expect(button(/executar/i)).toBeEnabled();
  });

  it('tells when the program ends away from the goal', async () => {
    const user = userEvent.setup();
    render(
      <SimulatorPanel program={program(forward)} canRun isEmpty={false} world={corridor} speeds={FAST} />,
    );

    await user.click(button(/executar/i));

    await waitFor(() => expect(status()).toHaveTextContent('ainda não chegou na estrela'));
  });

  it('shows a collision with an obstacle', async () => {
    const user = userEvent.setup();
    const blocked: World = { ...corridor, obstacles: [{ x: 1, y: 0 }] };
    render(
      <SimulatorPanel program={program(forward)} canRun isEmpty={false} world={blocked} speeds={FAST} />,
    );

    await user.click(button(/executar/i));

    await waitFor(() => expect(status()).toHaveTextContent('Opa! O robô bateu em um obstáculo.'));
    expect(robot()).toHaveAttribute('data-x', '0');
  });

  it('shows when the robot tries to leave the map', async () => {
    const user = userEvent.setup();
    render(
      <SimulatorPanel
        program={program({ type: 'move', direction: 'backward' })}
        canRun
        isEmpty={false}
        world={corridor}
        speeds={FAST}
      />,
    );

    await user.click(button(/executar/i));

    await waitFor(() => expect(status()).toHaveTextContent('Opa! O robô tentou sair do mapa.'));
  });

  it('finishes at once when nothing moves', async () => {
    const user = userEvent.setup();
    const neverTrue: Statement = {
      type: 'if',
      condition: { type: 'sensor', sensor: 'obstacleAhead' },
      thenBody: [forward],
    };
    render(<SimulatorPanel program={program(neverTrue)} canRun isEmpty={false} world={corridor} />);

    await user.click(button(/executar/i));

    expect(status()).toHaveTextContent('ainda não chegou na estrela');
  });

  it('pauses, resumes and restarts', async () => {
    const user = userEvent.setup();
    const longWorld: World = { ...corridor, width: 6, goal: null };
    render(
      <SimulatorPanel
        program={program(forward, forward, forward)}
        canRun
        isEmpty={false}
        world={longWorld}
        speeds={SLOW}
      />,
    );

    await user.click(button(/executar/i));
    expect(status()).toHaveTextContent('Executando...');
    await user.click(button(/parar/i));
    expect(status()).toHaveTextContent(/Pausado no passo \d de 3\./);
    expect(button(/parar/i)).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Velocidade'), 'rapido');
    await user.click(button(/executar/i));
    await waitFor(() => expect(robot()).toHaveAttribute('data-x', '3'), { timeout: 3000 });

    await user.click(button(/reiniciar/i));
    expect(robot()).toHaveAttribute('data-x', '0');
    expect(status()).toHaveTextContent('Clique em Executar');
    expect(button(/reiniciar/i)).toBeDisabled();
  });

  it('goes back to the start when the program changes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SimulatorPanel program={program(forward)} canRun isEmpty={false} world={corridor} speeds={FAST} />,
    );
    await user.click(button(/executar/i));
    await waitFor(() => expect(robot()).toHaveAttribute('data-x', '1'));

    rerender(
      <SimulatorPanel
        program={program(forward, forward)}
        canRun
        isEmpty={false}
        world={corridor}
        speeds={FAST}
      />,
    );

    expect(robot()).toHaveAttribute('data-x', '0');
    expect(status()).toHaveTextContent('Clique em Executar');
  });
});
