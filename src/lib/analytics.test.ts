import { describe, expect, test, beforeEach, afterEach, vi } from "vitest";
import { track, getEvents, getAnonId, resetEvents, setDispatcher } from "./analytics";

describe("analytics.track", () => {
  beforeEach(() => resetEvents());
  afterEach(() => setDispatcher(null));

  test("事件进入内存队列并带匿名 ID", () => {
    track("example_click");
    const events = getEvents();
    expect(events).toHaveLength(1);
    expect(events[0].event).toBe("example_click");
    expect(events[0].anonId).toBe(getAnonId());
    expect(typeof events[0].ts).toBe("number");
  });

  test("隐私：amountUsd 明文不入队（PRD 埋点表约束）", () => {
    track("portfolio_submitted", { positions: 3, hasCrypto: true, amountUsd: 99999 });
    const e = getEvents()[0];
    expect(e.props.amountUsd).toBeUndefined();
    expect(e.props.positions).toBe(3);
  });

  test("落库分发：dispatcher 收到脱敏后的事件（Vercel Analytics 桥接）", () => {
    const dispatcher = vi.fn();
    setDispatcher(dispatcher);
    track("portfolio_submitted", { positions: 3, amountUsd: 88888 });
    expect(dispatcher).toHaveBeenCalledTimes(1);
    const [name, props] = dispatcher.mock.calls[0];
    expect(name).toBe("portfolio_submitted");
    expect(props.amountUsd).toBeUndefined();
    expect(props.positions).toBe(3);
  });

  test("环形队列：超过 100 条丢弃最旧", () => {
    for (let i = 0; i < 105; i++) track("report_completed", { ms: i });
    const events = getEvents();
    expect(events).toHaveLength(100);
    expect(events[0].props.ms).toBe(5);
  });

  test("匿名 ID 稳定（同会话重复获取相同）", () => {
    expect(getAnonId()).toBe(getAnonId());
    expect(String(getAnonId()).length).toBeGreaterThan(0);
  });
});

test("嵌套持仓与派生金额不进入事件队列", () => {
  track("portfolio_submitted", { positions: [{ amountUsd: 1234 }], var95Usd: 888, lossUsd: 111 });
  expect(getEvents().at(-1)?.props).toEqual({});
});

test("旧分享参数、自由文本与伪装金额均不进入埋点、控制台和队列", () => {
  const log = vi.spyOn(console, "debug").mockImplementation(() => {});
  const send = vi.fn();
  setDispatcher(send);
  try {
    const raw = { url: "/share?p=AAPL:76543.21", p: "BTC:76543.21", value: 76543.21, positions: 76543.21, stage: "76543.21" };
    track("share_card_open", { ...raw, score: 4.7 });
    track("report_failed", raw);
    expect(send.mock.calls).toEqual([["share_card_open", {score: 4.7}], ["report_failed", {}]]);
    expect(getEvents().slice(-2).map(e => e.props)).toEqual([{score: 4.7}, {}]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("76543");
  } finally {
    log.mockRestore();
    setDispatcher(null);
  }
});
