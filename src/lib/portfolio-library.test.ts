import { expect, test, vi } from "vitest";
import { deleteHistory, readPlans, renamePlan, deletePlan, LESSONS, LIBRARY_KEY, readLibrary, savePlan } from "./portfolio-library";

function memory(raw: string | null = null) {
  return {
    getItem: () => raw,
    setItem: vi.fn((_key: string, value: string) => { raw = value; }),
    removeItem: vi.fn(() => { raw = null; }),
  };
}

test("示例权重可保存、去重、恢复和删除，最后一项清空存储键", () => {
  const store = memory();
  for (const lesson of LESSONS) expect(savePlan(store, lesson.rows)).toBe("saved");
  const first = LESSONS[0].rows;
  expect(savePlan(store, [...first].reverse())).toBe("duplicate");
  expect(readLibrary(store).plans).toEqual(LESSONS.map(l => l.rows).reverse());
  expect(deletePlan(store, first)).toHaveLength(LESSONS.length - 1);
  for (const lesson of LESSONS.slice(1)) deletePlan(store, lesson.rows);
  expect(store.removeItem).toHaveBeenCalledWith(LIBRARY_KEY);
  expect(store.getItem()).toBeNull();
});

test("只允许代码和权重，剥离引擎金额、分享参数及任意名称", () => {
  const store = memory();
  const rows = LESSONS[0].rows.map(row => ({ ...row, amountUsd: 75319, name: "private", url: "?p=BTC:100" }));
  expect(savePlan(store, rows)).toBe("saved");
  expect(JSON.parse(store.getItem()!)).toEqual([LESSONS[0].rows]);
});

test("损坏 JSON、重复代码、非法比例不会污染其他组合", () => {
  const valid = LESSONS[1].rows;
  const store = memory("{broken");
  expect(readLibrary(store)).toEqual({ plans: [], damaged: true });
  expect(store.setItem).not.toHaveBeenCalled();
  const invalid = [
    [], [null], [{ symbol: "FAKE", weight: 0.2 }, valid[0]],
    [{ symbol: "aapl", weight: 0.2 }, ...valid],
    ...[0, -1, 0.3, "0.2", false].map(weight => [{ symbol: "MSFT", weight }, valid[0]]),
  ];
  expect(readLibrary(memory(JSON.stringify([...invalid, valid])))).toEqual({ plans: [valid], damaged: true });
  expect(savePlan(store, [{symbol:"BTC",weight:NaN}, valid[0]])).toBe("invalid");
  expect(savePlan(store, valid)).toBe("saved");
  expect(readLibrary(store)).toEqual({ plans: [valid], damaged: false });
});

test("写入失败不会清空旧方案或返回成功", () => {
  const store = memory(JSON.stringify([LESSONS[0].rows]));
  store.setItem.mockImplementation(() => { throw new Error("quota"); });
  expect(() => savePlan(store, LESSONS[1].rows)).toThrow("quota");
  expect(readLibrary(store).plans).toEqual([LESSONS[0].rows]);
});

test("并列最大持仓换序改变腰斩对象，保留为两套方案", () => {
  const store = memory();
  const rows = [{symbol:"AAPL",weight:0.5},{symbol:"BTC",weight:0.5}];
  expect(savePlan(store,rows)).toBe("saved");
  expect(savePlan(store,[...rows].reverse())).toBe("saved");
  expect(deletePlan(store,rows)[0][0].symbol).toBe("BTC");
});

const baseline = {
  generatedAt: "2026-01-01T01:00:00.000Z", dataMode: "snapshot" as const, simulated: false,
  score: 6, annualVol: 0.24, maxDrawdown: 0.31, var95Pct: 0.028, topWeight: 0.8, leader: "AAPL",
  scenarios: ["2008级股灾", "2022币灾", "主导资产腰斩"].map(name => ({ name, lossPct: 0.4 })),
};

test("旧方案可命名，多份基线独立冻结，删除一条不影响其他日期或权重", () => {
  const rows = LESSONS[1].rows;
  const store = memory(JSON.stringify([rows]));
  expect(renamePlan(store, rows, "  春季  ")).toBe("saved");
  expect(savePlan(store, rows, baseline)).toBe("saved");
  expect(savePlan(store, rows, { ...baseline, score: 8 })).toBe("duplicate");
  const old = readPlans(store).records[0];
  const next = { ...baseline, generatedAt: "2026-01-02T01:00:00.000Z", score: 8 };
  expect(savePlan(store, rows, next)).toBe("saved");
  expect(() => deletePlan(store, rows, old)).toThrow("stale");
  expect(readPlans(store).records[0].history).toEqual([next, baseline]);
  expect(deleteHistory(store, rows, baseline)).toBe(true);
  expect(deleteHistory(store, rows, baseline)).toBe(false);
  expect(readPlans(store).records).toEqual([{ rows, name: "春季", history: [next] }]);
});

test("重名与不合法名称不覆盖方案，存储空间不足保留旧值", () => {
  const rows = LESSONS[1].rows;
  const store = memory(JSON.stringify([rows, LESSONS[2].rows]));
  renamePlan(store, rows, "Test");
  const initial = store.getItem();
  expect(renamePlan(store, LESSONS[2].rows, "test")).toBe("duplicate");
  for (const name of ["  ", "账户123456", "123.45", "https://bad", "很".repeat(25)])
    expect(renamePlan(store, rows, name)).toBe("invalid");
  store.setItem.mockImplementation(() => { throw Error("quota"); });
  expect(() => savePlan(store, rows, baseline)).toThrow("quota");
  expect(store.getItem()).toBe(initial);
});

test("损坏的单条基线被隔离，重写不透传金额", () => {
  const rows = LESSONS[1].rows;
  const store = memory(JSON.stringify([{ rows, history: [null, { ...baseline, amountUsd: 75319 }] }]));
  expect(readPlans(store)).toEqual({ damaged: true, records: [{ rows, name: "", history: [baseline] }] });
  renamePlan(store, rows, "冬季");
  expect(store.getItem()).not.toContain("75319");
});
