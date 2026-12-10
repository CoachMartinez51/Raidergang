/** "204-207" or "205" → [low, high] */
export function parseGoal(goal: string | null | undefined): [number, number] | null {
  if (!goal) return null;
  const nums = goal.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  if (!nums.length) return null;
  return [Math.min(...nums), Math.max(...nums)];
}
