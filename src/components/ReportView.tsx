"use client";

import { Allocation, Attribution } from "./RiskBreakdown";
import SimulationLab from "./SimulationLab";
import { stressLeader } from "@/lib/engine/history";
import { SavePortfolio } from "./PortfolioLibrary";
import type { AiReport, EngineOutput, SimulationData } from "@/lib/types";
import ScenarioComparison from "./ScenarioComparison";
import { modeLabel, type Baseline } from "./scenario-baseline";
import Heatmap from "./Heatmap";
import { track } from "@/lib/analytics";
import { useRef, useState } from "react";
import { buildCardData } from "@/lib/share-card";
import ShareCard from "./ShareCard";

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const usd = (x: number) => `$${x.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

interface Props {
  engine: EngineOutput;
  ai: AiReport;
  simulation?: SimulationData;
  example?: boolean;
  ratioOnly: boolean;
  baseline: Baseline | null;
  onCompare: () => void;
  onClear: () => void;
}

export default function ReportView({ engine, example, ai, baseline, onCompare, onClear, simulation, ratioOnly }: Props) {
  const [tab, setTab] = useState("风险总览");
  const rows = engine.attribution;
  const top = rows?.slice().sort((a,b) => (b.contribution ?? 0) - (a.contribution ?? 0))[0];
  const m = engine.metrics;
  const dialog = useRef<HTMLDialogElement>(null);
  const [opening, setOpening] = useState(0);
  const [qr, setQr] = useState("");
  const [failed, setFailed] = useState(false);
  const card = buildCardData(engine);
  const openShareCard = async () => {
    track("share_card_open", { score: engine.score.total, positions: engine.positions.length });
    setOpening(n=>n+1);
    dialog.current?.showModal();
    if (dialog.current) dialog.current.scrollTop = 0;
    setFailed(false);
    try {
      const QRCode = (await import("qrcode")).default;
      setQr(await QRCode.toDataURL(card.shareUrl, { margin: 1, width: 240 }));
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="space-y-6">
      <dialog ref={dialog} aria-label="分享卡片" className="m-auto w-96 max-w-[94vw] rounded-3xl p-4 share-dialog backdrop:bg-slate-950">
        {qr ? <ShareCard key={opening} example={example} card={card} qr={qr} /> : <p role="status">{failed ? "生成失败，请关闭重试" : "正在生成卡片…"}</p>}
        <button className="mt-4 w-full py-2 text-emerald-800 print:hidden" onClick={() => dialog.current?.close()}>关闭</button>
      </dialog>
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">组合风险报告</h1>
          <span className={`rounded-lg px-3 py-1 text-sm font-medium ${engine.dataMode === "snapshot"
            ? "bg-amber-100 text-amber-950" : "bg-emerald-100 text-emerald-950"}`}>
            {modeLabel[engine.dataMode]}
          </span>
        </div>
        {ratioOnly && <p className="mt-2 text-sm text-emerald-900">按权重体检 · 未填写市值，仅展示比例</p>}
        {engine.sample && <p className="mt-2 text-sm leading-6 text-slate-700">
          组合样本区间 <span className="inline-block">{engine.sample.start} 至 {engine.sample.end}</span>{" "}
          <span className="inline-block">{engine.sample.returns} 个日收益样本</span>
        </p>}
        <details className="mt-1 text-sm leading-6 text-slate-700"
          onToggle={e => { if (e.currentTarget.open) track("ai_disclosure_open"); }}>
          <summary className="w-fit py-2 font-medium text-emerald-800">行情来源与解读方式</summary>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <p>股票和指数行情来自 Yahoo Finance，加密资产行情来自 Binance。组合使用各持仓能对齐的日期，基准和压力情景有各自的取数区间。</p>
            <p>{engine.dataMode === "snapshot"
              ? "本次计算至少有一项使用了内置历史快照，可能涉及持仓、基准或压力情景。结果仅用于演示，不代表最新行情。"
              : engine.dataMode === "cache"
                ? "本次计算包含先前取得的缓存行情，最新报价可能尚未反映在报告中。"
                : "本次计算使用在线取得的日线行情。样本截止日以可对齐的数据为准。"}</p>
            <p>{ai.source === "llm"
              ? "计算引擎生成指标，模型撰写本次解读。请以指标和评分明细为准。"
              : "计算引擎生成指标，本次解读使用内置规则。公开网页版不调用 AI 模型。"}</p>
          </div>
        </details>
      </header>

      {rows && (
        <nav aria-label="报告视图" className="report-tabs print:hidden">
          {["风险总览", "波动归因", "模拟实验室"].map(item=>(
            <button key={item} aria-pressed={tab===item} onClick={()=>setTab(item)}>{item}</button>
          ))}
        </nav>
      )}
      {rows && tab === "波动归因" && (
        <div className="grid items-start gap-5 md:grid-cols-[1.3fr_1fr]">
          <Attribution rows={rows}/>
          <div className="space-y-4">
            <Allocation rows={rows}/>
            <button className="primary w-full" onClick={()=>{setTab("模拟实验室");window.scrollTo(0,0);}}>调整权重，查看贡献变化 →</button>
          </div>
        </div>
      )}
      {rows && <div hidden={tab !== "模拟实验室"}>
        {simulation ? <SimulationLab active={tab === "模拟实验室"} engine={engine} data={simulation} ratioOnly={ratioOnly}/> :
          <p role="status">本次报告没有可用的模拟样本，请重新体检。</p>}
      </div>}
      <div hidden={tab !== "风险总览"} className="space-y-5">
      <div className={rows ? "grid items-stretch gap-4 md:grid-cols-[1.45fr_1fr]" : ""}>
      {/* 体质分 */}
      <section className="score rounded-2xl p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <span className="text-5xl font-bold text-slate-900">{engine.score.total}</span>
            <span className="text-lg text-slate-400">/ 10 风险体质分</span>
          </div>
          <button
            onClick={openShareCard}
            className="shrink-0 rounded-full border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
          >
            生成分享卡片
          </button>
        </div>
        {top && top.contribution !== null &&
          <button className="mt-5 rounded-lg bg-white/10 px-3 py-2 text-left text-sm font-medium" onClick={() => setTab("波动归因")}>
            主要波动来源 · {top.symbol} 贡献 {pct(top.contribution)} →
          </button>}
        <p className="mt-3 text-sm">{ai.summary}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-3 text-sm">
          <p>分数越高，风险越高。评分不代表亏损概率。</p>
          <a className="py-1 font-semibold text-emerald-100 underline underline-offset-4" href="#scenarios">
            {baseline ? "查看两组情景对比 ↓" : "查看压力情景 ↓"}
          </a>
        </div>
      </section>

      {rows && <Allocation rows={rows}/>}
      </div>
      {rows && <div className="flex flex-wrap items-start justify-between gap-3">
        <button className="primary px-5" onClick={()=>{setTab("模拟实验室");window.scrollTo(0,0);}}>进入模拟实验室 →</button>
        <SavePortfolio rows={rows} simulation={simulation} engine={engine}/>
      </div>}
      {/* 指标卡 */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard title="年化波动率" value={pct(m.annualVol)} hint="反映日收益的起伏程度，上涨和下跌都会增加波动。" />
        <MetricCard title="最大回撤" value={pct(m.maxDrawdown)} hint="样本期内，从此前高点到随后低点的最大跌幅。" />
        <MetricCard title="VaR（95%，单日）" value={pct(m.var95Pct)} hint={ratioOnly ? "按历史日收益估计，实际损失可能更高。" : `历史亏损阈值约 ${usd(m.var95Usd)}，实际损失可能更高`} />
        <MetricCard title="持仓集中度" value={pct(m.topWeight)} hint={`最大一项的市值占比 · HHI ${m.hhi.toFixed(3)}`} />
      </section>
      <p className="text-sm text-slate-500">
        基准对照：组合波动率 ≈ 恒生指数的 <b>{m.benchmarkVolMultiple.hsi.toFixed(2)}×</b>
        、标普500 的 <b>{m.benchmarkVolMultiple.spx.toFixed(2)}×</b>。
      </p>

      <details className="panel">
        <summary className="cursor-pointer font-semibold">评分明细与权重</summary>
        <p className="mt-3 text-sm leading-6 text-slate-700">先把各项原始值换成单项风险分，再按权重加总。相关性越高，持仓越容易同向变动。集中度一项按最大持仓占比计分，HHI 另用于观察整体集中程度。</p>
        <table className="mt-4 w-full text-right text-sm">
          <thead><tr><th className="text-left">指标</th><th>原始值</th><th>单项分</th><th>权重</th></tr></thead>
          <tbody>{engine.score.detail.map(d => (
            <tr key={d.metric} className="border-t border-slate-100">
              <th className="py-3 text-left font-medium">{d.metric}</th>
              <td>{d.metric.includes("相关性") ? d.raw.toFixed(2) : pct(d.raw)}</td>
              <td>{d.score.toFixed(1)}</td><td>{pct(d.weight)}</td>
            </tr>
          ))}</tbody>
        </table>
      </details>

      <ScenarioComparison leader={stressLeader(engine)} ratioOnly={ratioOnly} scenarios={engine.scenarios} baseline={baseline} onCompare={onCompare} onClear={onClear} />

      {/* 相关性 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">资产相关性</h2>
        <div className="mt-4">
          <Heatmap symbols={engine.correlation.symbols} matrix={engine.correlation.matrix} />
        </div>
      </section>

      {/* 风险解读 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">风险解读</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">
            {ai.source === "llm" ? "AI 撰写 · 数字已校验" : "内置规则"}
          </span>
        </div>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-slate-700">
          {ai.riskPoints.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ol>
        <h3 className="mt-5 text-sm font-semibold text-slate-500">三个值得自查的问题</h3>
        <ul className="mt-2 space-y-2 text-slate-700">
          {ai.selfChecks.map((q, i) => (
            <li key={i} className="rounded-xl bg-slate-50 px-4 py-2.5">
              {q}
            </li>
          ))}
        </ul>
      </section>

      <details className="panel text-sm leading-6 text-slate-700">
        <summary className="font-semibold">指标算法与局限</summary>
        <div className="mt-3 space-y-2">
          <p>年化波动率取对齐后日收益的标准差，含股票的组合乘以 √252，纯加密资产组合乘以 √365。</p>
          <p>单日 VaR 使用历史日收益的 5% 分位估计损失阈值，极端行情下损失可能更大。</p>
          <p>相关性采用皮尔逊相关系数。HHI 是各项持仓权重的平方和，数值越大，持仓越集中。</p>
          <p>情景假设见各项下的“如何估算”。历史表现不代表未来。</p>
        </div>
      </details>
      </div>
      <p className="text-center text-sm text-slate-600">本报告为风险教育内容，不构成投资建议。</p>
    </div>
  );
}

function MetricCard({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 shadow-sm">
      <p className="text-sm text-slate-500">{title}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{hint}</p>
    </div>
  );
}
