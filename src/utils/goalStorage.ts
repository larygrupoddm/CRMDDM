const GOALS_STORAGE_KEY = 'meu_crm_acordos_metas_v1';

type GoalsMap = Record<string, number>;

function readGoalsMap(): GoalsMap {
  try {
    const raw = window.localStorage.getItem(GOALS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as GoalsMap;
  } catch {
    return {};
  }
}

export function getMonthlyGoalTarget(monthKey: string): number {
  const map = readGoalsMap();
  const value = Number(map[monthKey]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function saveMonthlyGoalTarget(monthKey: string, targetAmount: number): void {
  const map = readGoalsMap();
  if (targetAmount > 0) {
    map[monthKey] = Math.round(targetAmount * 100) / 100;
  } else {
    delete map[monthKey];
  }
  try {
    window.localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignora falha de armazenamento local
  }
}
