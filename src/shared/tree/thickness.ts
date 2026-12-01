// Drawn thickness multiplier by branch level, so trunks look like bonsai.
// Only affects drawing: tree shapes, puzzles and scoring are unchanged.
// Shared so the 3D view and the splash preview draw the same tree.

const THICKNESS = [1.9, 1.4, 1.15, 1]

/** How much thicker a branch at this level is drawn than generated. */
export function thickness(level: number): number {
  return THICKNESS[level] ?? 1
}
