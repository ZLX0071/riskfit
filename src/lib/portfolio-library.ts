import { parseHistory, type HistorySnapshot } from "./engine/history";
import { positionsFromWeights } from "./engine/weights";
import { normalizePositions } from "./api/positions";
import { EXAMPLE_POSITIONS } from "./example";

export type Allocation = { symbol: string; weight: number }[];
export const LIBRARY_KEY = "riskfit.weights.v1";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const exampleTotal = EXAMPLE_POSITIONS.reduce((sum, row) => sum + row.amountUsd, 0);

export const LESSONS: { title: string; rows: Allocation }[] = [
  {
    title: "跨市场组合",
    rows: EXAMPLE_POSITIONS.map(({ symbol, amountUsd }) => ({ symbol, weight: amountUsd / exampleTotal })),
  },
  {
    title: "单一持仓集中",
    rows: [{ symbol: "AAPL", weight: 0.8 }, { symbol: "MSFT", weight: 0.2 }],
  },
  {
    title: "加密资产联动",
    rows: [{ symbol: "BTC", weight: 0.5 }, { symbol: "ETH", weight: 0.3 }, { symbol: "SOL", weight: 0.2 }],
  },
];

// 只接收比例，白名单、持仓数量与代码归一化沿用持仓契约。禁止整行透存。
function project(input: unknown): Allocation | null {
  if (!Array.isArray(input) || !input.every(row => typeof row?.weight === "number" && row.weight < 1)) return null;
  const result = normalizePositions(positionsFromWeights(input));
  if (!result.ok || result.positions.length !== input.length) return null;
  const sum = result.positions.reduce((total, p) => total + p.amountUsd, 0);
  if (Math.abs(sum - 1) > 1e-10) return null;
  return result.positions.map(({ symbol, amountUsd }) => ({ symbol, weight: amountUsd }));
}

export function samePlan(a: Allocation, b: Allocation): boolean {
  // Equal largest weights use the first asset for the halving stress case.
  const leader = (rows: Allocation) => rows.reduce((x, y) => x.weight >= y.weight ? x : y).symbol;
  return a.length === b.length && leader(a) === leader(b) && a.every(row =>
    b.some(other => row.symbol === other.symbol && Math.abs(row.weight - other.weight) < 1e-12),
  );
}

export interface Plan {
  rows: Allocation;
  name: string;
  history: HistorySnapshot[];
}

function validName(input: unknown): input is string {
  return typeof input === "string" && /^[\p{L}\d _-]{1,24}$/u.test(input)
    && /\p{L}/u.test(input) && !/\d{5}/.test(input);
}

export function readPlans(store: Store): { records: Plan[]; damaged: boolean } {
  return parsePlans(store.getItem(LIBRARY_KEY));
}

function parsePlans(raw: string | null): { records: Plan[]; damaged: boolean } {
  const records: Plan[] = [];
  if (raw === null) return { records, damaged: false };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { records, damaged: true };
  }
  if (!Array.isArray(data)) return { records, damaged: true };
  let damaged = false;
  for (const item of data) {
    const rows = project(Array.isArray(item) ? item : item?.rows);
    if (!rows || records.some(p => samePlan(p.rows, rows))) {
      damaged = true;
      continue;
    }
    const name = validName(item.name) ? item.name.trim() : "";
    const history: HistorySnapshot[] = [];
    if ((item.name && !name) || (!Array.isArray(item) && !Array.isArray(item.history))) damaged = true;
    if (Array.isArray(item.history)) {
      for (const entry of item.history) {
        const snap = parseHistory(entry);
        if (snap && rows.some(r => r.symbol === snap.leader)
          && !history.some(h => sameReport(h, snap))) history.push(snap);
        else damaged = true;
      }
    }
    records.push({ rows, name, history });
  }
  return { records, damaged };
}

function sameReport(a: HistorySnapshot, b: HistorySnapshot) {
  return a.generatedAt === b.generatedAt && a.simulated === b.simulated;
}

class PlanConflict extends Error {}

export function planWriteError(error: unknown, fallback: string) {
  return error instanceof PlanConflict ? error.message : fallback;
}

// All browser mutations share this exclusive origin lock. Only compare the
// affected plan: changes to unrelated plans must survive the re-read.
export async function withPlanLock<T>(store: Store, expected: Plan | undefined, change: () => T) {
  if (!navigator.locks?.request) {
    throw new PlanConflict("当前浏览器无法安全协调多个标签页，本机方案暂时只读。请在支持 Web Locks 的安全环境中打开。");
  }
  return navigator.locks.request(LIBRARY_KEY, () => {
    if (expected) {
      const current = readPlans(store).records.find(p => samePlan(p.rows, expected.rows));
      if (!current || current.name !== expected.name ||
          expected.history.some(h => !current.history.some(c => sameReport(c, h)))) {
        throw new PlanConflict("方案已在其他标签页更改或删除，请重新核对。");
      }
    }
    return change();
  });
}

// One atomic write. Leave plain, unnamed weight-only entries in the original format.
function write(store: Store, records: Plan[]) {
  if (!records.length) store.removeItem(LIBRARY_KEY);
  else store.setItem(LIBRARY_KEY, JSON.stringify(records.map(p => p.name || p.history.length ? p : p.rows)));
}

export function readLibrary(store: Store) {
  const { records, damaged } = readPlans(store);
  return { plans: records.map(p => p.rows), damaged };
}

export function savePlan(store: Store, input: Allocation, entry?: HistorySnapshot) {
  const rows = project(input);
  const snap = entry && parseHistory(entry);
  if (!rows || (entry && (!snap || !rows.some(r => r.symbol === snap.leader)))) return "invalid";
  const { records } = readPlans(store);
  const plan = records.find(p => samePlan(p.rows, rows));
  if (plan) {
    if (!snap || plan.history.some(h => sameReport(h, snap))) return "duplicate";
    plan.history.unshift(snap);
  } else records.unshift({ rows, name: "", history: snap ? [snap] : [] });
  write(store, records);
  return "saved";
}

export function renamePlan(store: Store, target: Allocation, input: string) {
  const name = input.trim();
  if (!validName(name)) return "invalid";
  const { records } = readPlans(store);
  const plan = records.find(p => samePlan(p.rows, target));
  if (!plan) return "missing";
  if (records.some(p => p !== plan && p.name.toLowerCase() === name.toLowerCase())) return "duplicate";
  plan.name = name;
  write(store, records);
  return "saved";
}

export function deleteHistory(store: Store, target: Allocation, entry: HistorySnapshot) {
  const { records } = readPlans(store);
  const plan = records.find(p => samePlan(p.rows, target));
  if (!plan || !plan.history.some(h => sameReport(h, entry))) return false;
  plan.history = plan.history.filter(h => !sameReport(h, entry));
  write(store, records);
  return true;
}

export function deletePlan(store: Store, target: Allocation, expected?: Plan): Allocation[] {
  const { records } = readPlans(store);
  const current = records.find(p => samePlan(p.rows, target));
  if (expected && JSON.stringify(current) !== JSON.stringify(expected)) throw Error("stale");
  const remaining = records.filter(p => p !== current);
  write(store, remaining);
  return remaining.map(p => p.rows);
}

const FORMAT = "riskfit.plans.v1";
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

function validatedPlans(data: unknown) {
  if (!Array.isArray(data) || !data.length || data.some(p =>
    typeof p?.name !== "string" || !Array.isArray(p.history) || !Array.isArray(p.rows))) {
    throw new PlanConflict("备份为空或格式错误。");
  }
  const { records, damaged } = parsePlans(JSON.stringify(data));
  if (damaged || records.some(plan => {
    const largest = plan.rows.reduce((a,b) => a.weight >= b.weight ? a : b);
    return plan.history.some(h => h.leader !== largest.symbol || Math.abs(h.topWeight - largest.weight) > 1e-10);
  })) throw new PlanConflict("备份含重复方案、无效权重或异常基线，未导入。");
  return records;
}

function encodeBackup(plans: Plan[], overflow: string) {
  const text = JSON.stringify({ format: FORMAT, plans });
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new PlanConflict(overflow);
  return text;
}

export function exportPlans(store: Store) {
  const { records, damaged } = readPlans(store);
  if (damaged) throw new PlanConflict("本机记录不完整，请先核对。");
  return encodeBackup(validatedPlans(records), "备份超过 2 MB。");
}

export function previewPlans(store: Store, text: string) {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new PlanConflict("备份超过 2 MB。");
  const data = JSON.parse(text);
  if (data?.format !== FORMAT) throw new PlanConflict("无法识别备份版本。");
  const incoming = validatedPlans(data.plans);
  const expected = store.getItem(LIBRARY_KEY);
  const { records, damaged } = parsePlans(expected);
  if (damaged) throw new PlanConflict("本机记录不完整，请先核对。");
  let changed = false;
  const lines = incoming.map(plan => {
    const line = (status: string) => ({ name: plan.name, rows: plan.rows, status });
    const local = records.find(p => samePlan(p.rows, plan.rows));
    if (local) {
      const extra = plan.history.filter(h => !local.history.some(old => sameReport(old, h)));
      if (extra.length) {
        changed = true;
        local.history.push(...extra);
        local.history.sort((a,b) => b.generatedAt.localeCompare(a.generatedAt));
      }
      return line("保留本机方案" + (extra.length ? "，补入 " + extra.length + " 条基线" : "，无新增"));
    }
    if (plan.name && records.some(p => p.name.toLowerCase() === plan.name.toLowerCase())) {
      return line("跳过重名方案");
    }
    changed = true;
    records.push(plan);
    return line("新增方案及 " + plan.history.length + " 条基线");
  });
  // Size the deduplicated export, including its envelope, before offering confirmation.
  if (changed) encodeBackup(records, "合并后备份超过 2 MB，无法恢复。本机方案未更改。");
  return { expected, records, lines, changed };
}

export function restorePlans(store: Store, preview: ReturnType<typeof previewPlans>) {
  return withPlanLock(store, undefined, () => {
    if (store.getItem(LIBRARY_KEY) !== preview.expected) throw new PlanConflict("本机方案已变化，请重新选择备份。");
    if (preview.changed) write(store, preview.records);
  });
}
