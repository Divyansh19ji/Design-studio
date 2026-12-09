import { applyPatches, type Patch } from 'immer';
import type { Project } from './schema.js';

export interface HistoryEntry {
  id: string;
  label: string;
  patches: Patch[];
  inversePatches: Patch[];
  timestamp: number;
}

export interface HistoryState {
  past: HistoryEntry[];
  future: HistoryEntry[];
  maxEntries: number;
}

export function createHistoryState(maxEntries = 100): HistoryState {
  return {
    past: [],
    future: [],
    maxEntries,
  };
}

export function pushHistoryEntry(
  history: HistoryState,
  entry: Omit<HistoryEntry, 'id' | 'timestamp'>,
): HistoryState {
  if (entry.patches.length === 0 && entry.inversePatches.length === 0) {
    return history;
  }
  const fullEntry: HistoryEntry = {
    ...entry,
    id: `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
  };
  const nextPast = [...history.past, fullEntry];
  if (nextPast.length > history.maxEntries) {
    nextPast.shift();
  }
  return {
    ...history,
    past: nextPast,
    future: [],
  };
}

export function undoHistory(
  project: Project,
  history: HistoryState,
): { project: Project; history: HistoryState; undoneLabel?: string } {
  if (history.past.length === 0) {
    return { project, history };
  }
  const entry = history.past[history.past.length - 1];
  const prevProject = applyPatches(project, entry.inversePatches);
  return {
    project: prevProject,
    history: {
      ...history,
      past: history.past.slice(0, -1),
      future: [...history.future, entry],
    },
    undoneLabel: entry.label,
  };
}

export function redoHistory(
  project: Project,
  history: HistoryState,
): { project: Project; history: HistoryState; redoneLabel?: string } {
  if (history.future.length === 0) {
    return { project, history };
  }
  const entry = history.future[history.future.length - 1];
  const nextProject = applyPatches(project, entry.patches);
  return {
    project: nextProject,
    history: {
      ...history,
      past: [...history.past, entry],
      future: history.future.slice(0, -1),
    },
    redoneLabel: entry.label,
  };
}
