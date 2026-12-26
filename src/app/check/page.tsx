"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { normalizePositions } from "@/lib/api/positions";
import { EXAMPLE_POSITIONS } from "@/lib/example";
import { useSearchParams } from "next/navigation";
import type { AiReport, EngineOutput } from "@/lib/types";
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
  const [report, setReport] = useState<{ engine: EngineOutput; ai: AiReport } | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const autoRan = useRef(false);
  const scrollTracked = useRef(false);

  const run = useCallback(async (list: Holding[]) => {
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
    const timer = setInterval(() => setStep((s) => Math.min(2, s + 1)), 700);
    track("portfolio_submitted", { positions: list.length, hasCrypto: list.some((h) => findAsset(h.symbol)?.type === "CRYPTO") });
    const started = Date.now();
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(125000),
        body: JSON.stringify({ positions: parsed.positions }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: "服务暂时不可用" }));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const body = (await res.json()) as { engine: EngineOutput; ai: AiReport };
      track("report_completed", { score: body.engine.score.total, ms: Date.now() - started });
      setReport(body);
      setMode("report");
    } catch (e) {
      track("report_failed", { stage: "request" });
      setError(e instanceof Error && !(e instanceof TypeError || e instanceof DOMException) ? e.message : "网络连接失败或超时，请重试");
      setMode("edit");
    } finally {
      clearInterval(timer);
    }
  }, []);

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

  const toggle = (symbol: string) => {
    setError(null);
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
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {mode === "report" && report ? (
        <>
          <div className="flex items-center justify-between">
            <button className="text-emerald-800" onClick={edit}>← 修改持仓</button>
            <button className="text-sm text-slate-600" onClick={() => {setHoldings([]); setBaseline(null); edit();}}>新建组合</button>
          </div>
          <ReportView engine={report.engine} ai={report.ai} baseline={baseline}
            onCompare={() => {setBaseline(captureBaseline(report.engine)); edit();}}
            onClear={() => setBaseline(null)} />
        </>
      ) : (
        <>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">输入你的持仓</h1>
            <p className="mt-1 text-sm leading-6 text-slate-800">选择 2–8 项资产。资产代码和市值提交到服务器计算。公开网页版使用内置规则，不调用 AI 模型。刷新后需重新填写。</p>
          </div>
          {baseline && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-100 px-4 py-3 text-sm text-emerald-950">
              <p>已保留原组合情景，修改后再次体检即可比较。</p>
              <button className="py-1 font-semibold underline" onClick={() => setBaseline(null)}>取消比较</button>
            </div>
          )}
          {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
          <PositionEditor
            holdings={holdings}
            onToggle={toggle}
            onAmount={(symbol, amount) => {setError(null); setHoldings((prev) => prev.map((h) => (h.symbol === symbol ? { ...h, amountUsd: amount } : h))); }}
            onManualAdd={manualAdd}
            onSubmit={() => void run(holdings)}
          />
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
