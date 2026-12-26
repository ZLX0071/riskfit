"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { normalizePositions } from "@/lib/api/positions";
import { EXAMPLE_POSITIONS } from "@/lib/example";
import { useSearchParams } from "next/navigation";
import { LESSONS } from "@/lib/portfolio-library";
import { PortfolioLibrary } from "@/components/PortfolioLibrary";
import { Allocation } from "@/components/RiskBreakdown";
import type { Allocation as Plan } from "@/lib/portfolio-library";
import { positionsFromWeights } from "@/lib/engine/weights";
import type { AiReport, EngineOutput, SimulationData } from "@/lib/types";
import { ASSET_CATALOG, findAsset } from "@/lib/assets";
import { decodePositions } from "@/lib/share-url";
import { track } from "@/lib/analytics";
import PositionEditor, { type Holding } from "@/components/PositionEditor";
import { captureBaseline, type Baseline } from "@/components/scenario-baseline";
import ReportView from "@/components/ReportView";

type Mode = "edit" | "loading" | "report";

const LOADING_STEPS = ["读取行情…", "计算风险指标…", "整理报告…"];

function CheckFlow() {
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>("edit");
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [total, setTotal] = useState("");
  const [report, setReport] = useState<{ engine: EngineOutput; ai: AiReport; simulation?: SimulationData } | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [step, setStep] = useState(0);
  const autoRan = useRef(false);
  const scrollTracked = useRef(false);

  const run = useCallback(async (list: Holding[], ratioOnly = false) => {
    if (request.current) return;
    setRetryable(false);
    setCancelled(false);
    const parsed = normalizePositions(list);
    if (!parsed.ok) {
      setError(parsed.error);
      setMode("edit");
      return;
    }
    setError(null);
    window.scrollTo(0, 0);
    setMode("loading");
    setStep(0);
    scrollTracked.current = false;
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 125000);
    let canRetry = true;
    track("portfolio_submitted", { positions: list.length, hasCrypto: list.some((h) => findAsset(h.symbol)?.type === "CRYPTO") });
    const started = Date.now();
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ positions: parsed.positions, view: ratioOnly ? "weights" : undefined }),
      });
      if (request.current !== controller) return;
      if (!res.ok) {
        canRetry = res.status >= 500 || res.status === 408;
        const body = await res.json().catch(() => ({ error: "服务暂时不可用" }));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const body = (await res.json()) as { engine: EngineOutput; ai: AiReport };
      if (request.current !== controller) return;
      track("report_completed", { score: body.engine.score.total, ms: Date.now() - started });
      setReport(body);
      setMode("report");
    } catch (e) {
      if (request.current !== controller) return;
      setRetryable(canRetry);
      track("report_failed", { stage: "request" });
      setError(e instanceof Error && !(e instanceof TypeError || e instanceof DOMException) ? e.message : "网络连接失败或超时，请重试");
      setMode("edit");
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    const active = request.current;
    request.current = null;
    active?.abort();
  }, []);

  useEffect(() => {
    if (mode !== "loading") return;
    const timer = setInterval(() => setStep(s => Math.min(2, s + 1)), 700);
    return () => {
      clearInterval(timer);
      cancel();
    };
  }, [mode, cancel]);

  // 兼容旧链接，读取后清除地址栏参数。
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    const decoded = searchParams.has("p") ? decodePositions(searchParams.get("p"))
      : searchParams.has("example") ? EXAMPLE_POSITIONS : null;
    if (searchParams.has("p") || searchParams.has("example")) window.history.replaceState(null, "", "/check");
    if (!decoded && searchParams.has("p")) setError("链接中的持仓无效，请重新选择");
    if (decoded && decoded.length >= 2) {
      setHoldings(decoded);
      void run(decoded);
    } else {
      setMode("edit");
    }
  }, [searchParams, run]);

  // 报告阅读完成埋点：滚动到底
  useEffect(() => {
    if (mode !== "report") return;
    const onScroll = () => {
      if (scrollTracked.current) return;
      const bottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 40;
      if (bottom) {
        scrollTracked.current = true;
        track("report_scrolled_bottom");
      }
    };
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, [mode]);

  function clearNotice() {
    setCancelled(false);
    setError(null);
  }

  const toggle = (symbol: string) => {
    clearNotice();
    setHoldings((prev) =>
      prev.some((h) => h.symbol === symbol) ? prev.filter((h) => h.symbol !== symbol) : [...prev, { symbol, amountUsd: "" }],
    );
  };

  const manualAdd = (symbol: string): string | null => {
    if (holdings.length >= 8) return "最多支持 8 个持仓";
    if (!symbol) return "请输入代码";
    if (!ASSET_CATALOG.some((a) => a.symbol === symbol)) return `暂不支持代码 ${symbol}（请从目录选择）`;
    if (holdings.some((h) => h.symbol === symbol)) return "该资产已在列表中";
    toggle(symbol);
    return null;
  };

  function edit() {
    if (window.location.hash) window.history.replaceState(null, "", "/check");
    setReport(null);
    setMode("edit");
    window.scrollTo(0, 0);
  }

  if (mode === "loading") {
    return (
      <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-6">
        {LOADING_STEPS.map((label, i) => (
          <div key={label} className={`flex items-center gap-3 text-lg ${i <= step ? "text-slate-900" : "text-slate-300"}`}>
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${i < step ? "bg-emerald-600 text-white" : i === step ? "border-2 border-emerald-600 text-emerald-600" : "border-2 border-slate-200"}`}>
              {i < step ? "✓" : i + 1}
            </span>
            {label}
          </div>
        ))}
        <button type="button" className="min-h-11 rounded-xl border border-emerald-800 px-4 font-semibold text-emerald-900"
          onClick={() => {cancel(); setCancelled(true); setMode("edit");}}>取消等待</button>
      </div>
    );
  }

  // Edits replace the draft array. Do not infer example status from equal amounts.
  const example = plan ? LESSONS.some(item => item.rows === plan) : holdings === EXAMPLE_POSITIONS;
  const loaded = plan && positionsFromWeights(plan, total ? Number(total) : undefined);
  const validation = loaded && normalizePositions(loaded);
  return (
    <div className="space-y-5">
      {mode === "report" && report ? (
        <>
          <div className="flex items-center justify-between">
            <button className="text-emerald-800" onClick={edit}>← 修改持仓</button>
            <button className="text-sm text-slate-600" onClick={() => {setHoldings([]); setBaseline(null); setPlan(null); setTotal(""); edit();}}>新建组合</button>
          </div>
          {example && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950">
            {plan ? "教学示例 · 使用示例权重" : "教学示例 · 使用虚构持仓"}
          </p>}
          <ReportView example={example} engine={report.engine} ai={report.ai} baseline={baseline} simulation={report.simulation} ratioOnly={!!plan && !total}
            onCompare={() => {setBaseline(captureBaseline(report.engine)); edit();}}
            onClear={() => setBaseline(null)} />
        </>
      ) : (
        <>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">持仓管理</h1>
            <p className="mt-1 text-sm leading-6 text-slate-800">选择 2–8 项资产。资产代码和市值提交到服务器计算。公开网页版使用内置规则，不调用 AI 模型。未保存的输入在刷新后清除。</p>
          </div>
          {baseline && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-100 px-4 py-3 text-sm text-emerald-950">
              <p>已保留原组合情景，修改后再次体检即可比较。</p>
              <button className="py-1 font-semibold underline" onClick={() => setBaseline(null)}>取消比较</button>
            </div>
          )}
          {cancelled && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">
            已停止等待，保留当前输入。已发出的请求仍可能计入使用次数。
          </p>}
          {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-4 text-red-800">
            <p>{error}</p>
            {retryable && <button type="button" className="min-h-11 rounded-xl bg-white px-4 font-semibold text-red-900"
              onClick={()=>void run(loaded ?? holdings, !!plan && !total)}>重新体检</button>}
          </div>}
          {!plan && example && <p className="text-sm font-medium text-emerald-900">当前为虚构示例持仓，可直接修改。</p>}
          {plan && loaded ? (
            <div className="grid items-start gap-5 md:grid-cols-2">
              <Allocation rows={plan.map(row => ({...row, contribution:null}))} />
              <section className="panel space-y-4">
                <h2>按权重体检</h2>
                <p className="text-sm leading-6 text-slate-700">默认只显示百分比。需要估算美元损失时，可填写本次组合市值。金额不会保存到方案中。</p>
                <label className="block text-sm">组合市值（美元，选填）
                  <input className="mt-2 w-full" type="number" inputMode="decimal" min="0" step="any"
                    value={total} onChange={e=>{setTotal(e.target.value); clearNotice();}} placeholder="留空只看比例"/>
                </label>
                {validation && !validation.ok && <p role="alert" className="text-sm text-red-700">{validation.error}</p>}
                <button className="primary w-full" disabled={!validation?.ok} onClick={()=>void run(loaded,!total)}>开始体检 →</button>
                <button className="w-full py-2 text-sm text-emerald-800" onClick={()=>{setPlan(null);setTotal("");clearNotice();}}>返回持仓管理</button>
              </section>
            </div>
          ) : (
            <>
              <PortfolioLibrary onLoad={rows=>{setPlan(rows);setTotal("");clearNotice();window.scrollTo(0,0);}} />
              <PositionEditor
                holdings={holdings}
                onToggle={toggle}
                onAmount={(symbol, amount) => {clearNotice(); setHoldings((prev) => prev.map((h) => (h.symbol === symbol ? { ...h, amountUsd: amount } : h))); }}
                onManualAdd={manualAdd}
                onBatch={rows=>{ clearNotice(); setHoldings(rows); }}
                onSubmit={() => void run(holdings)}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function CheckPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
      <Suspense fallback={<p className="text-slate-400">加载中…</p>}>
        <CheckFlow />
      </Suspense>
    </main>
  );
}
