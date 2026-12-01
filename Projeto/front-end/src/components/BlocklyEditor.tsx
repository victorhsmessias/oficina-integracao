import { useEffect, useRef } from 'react';
import * as Blockly from 'blockly/core';
import * as PtBr from 'blockly/msg/pt-br';
import {
  workspaceToAstWithSources,
  type Program,
  type Statement,
  type StatementSources,
} from '../ast';
import { kidsTheme, registerBlocks, toolbox } from '../blocks';
import type { WorkspaceState } from '../services/api';
import { warningsByBlockId, type ValidationIssue } from '../validation';

interface BlocklyEditorProps {
  onProgramChange(program: Program): void;
  onWorkspaceChange?(state: WorkspaceState): void;
  initialState?: WorkspaceState;
  onLoadError?(error: unknown): void;
  issues?: readonly ValidationIssue[];
  highlightedStatement?: Statement | null;
}

Blockly.setLocale(PtBr as unknown as Record<string, string>);
registerBlocks();

export function BlocklyEditor({
  onProgramChange,
  onWorkspaceChange,
  initialState,
  onLoadError,
  issues,
  highlightedStatement = null,
}: BlocklyEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onProgramChange, onWorkspaceChange, onLoadError });
  const initialStateRef = useRef(initialState);
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const sourcesRef = useRef<StatementSources>(new Map());

  useEffect(() => {
    callbacksRef.current = { onProgramChange, onWorkspaceChange, onLoadError };
  }, [onProgramChange, onWorkspaceChange, onLoadError]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const workspace = Blockly.inject(container, {
      toolbox,
      theme: kidsTheme,
      renderer: 'zelos',
      trashcan: true,
      sounds: false,
      move: { scrollbars: true, drag: true, wheel: true },
      zoom: { controls: true, wheel: false, startScale: 0.9, maxScale: 2, minScale: 0.5 },
      grid: { spacing: 24, length: 2, colour: '#DCE4F0', snap: true },
    });

    workspaceRef.current = workspace;

    const emitChanges = () => {
      const { program, sources } = workspaceToAstWithSources(workspace);
      sourcesRef.current = sources;
      callbacksRef.current.onProgramChange(program);
      callbacksRef.current.onWorkspaceChange?.(Blockly.serialization.workspaces.save(workspace));
    };

    if (initialStateRef.current) {
      try {
        Blockly.serialization.workspaces.load(initialStateRef.current, workspace);
      } catch (error) {
        workspace.clear();
        callbacksRef.current.onLoadError?.(error);
      }
      emitChanges();
    }

    const handleEvent = (event: Blockly.Events.Abstract) => {
      if (event.isUiEvent) return;
      emitChanges();
    };
    workspace.addChangeListener(handleEvent);

    const resizeObserver = new ResizeObserver(() => Blockly.svgResize(workspace));
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      workspace.removeChangeListener(handleEvent);
      workspaceRef.current = null;
      workspace.dispose();
    };
  }, []);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;

    const warnings = warningsByBlockId(issues ?? [], sourcesRef.current);
    Blockly.Events.disable();
    try {
      for (const block of workspace.getAllBlocks(false)) {
        block.setWarningText(warnings.get(block.id) ?? null);
      }
    } finally {
      Blockly.Events.enable();
    }
  }, [issues]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const blockId = highlightedStatement ? sourcesRef.current.get(highlightedStatement) : undefined;
    workspace.highlightBlock(blockId ?? null);
  }, [highlightedStatement]);

  return (
    <div
      ref={containerRef}
      className="blockly-editor"
      aria-label="Área de montagem dos blocos"
      role="region"
    />
  );
}
