"use client";

import type { AiReport, EngineOutput } from "@/lib/types";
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
}

export default function ReportView({ engine, ai }: Props) {
  const m = engine.metrics;
  const dialog = useRef<HTMLDialogElement>(null);
  const [qr, setQr] = useState("");
  const [failed, setFailed] = useState(false);
  const card = buildCardData(engine);
  const openShareCard = async () => {
    track("share_card_open", { score: engine.score.total, positions: engine.positions.length });
    dialog.current?.showModal();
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
      <dialog ref={dialog} aria-label="分享卡片" className="m-auto w-96 max-w-[94vw] rounded-3xl p-4 backdrop:bg-slate-950/60">
        {qr ? <ShareCard card={card} qr={qr} /> : <p role="status">{failed ? "生成失败，请关闭重试" : "正在生成卡片…"}</p>}
        <button className="mt-4 w-full py-2 text-emerald-800" onClick={() => dialog.current?.close()}>关闭</button>
      </dialog>
      <p className="text-sm text-slate-600">{engine.correlation.symbols.join(" · ")} ｜ {engine.dataMode === "snapshot" ? "含内置快照，仅作演示" : engine.dataMode === "cache" ? "含缓存行情" : "在线行情"}</p>
      {engine.sample && <p className="text-sm text-slate-600">
        组合样本区间 {engine.sample.start} 至 {engine.sample.end} · {engine.sample.returns} 个日收益样本
      </p>}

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
        <p className="mt-3 text-slate-600">{ai.summary}</p>
        <p className="mt-2 text-xs text-slate-400">分数越高，风险越高 · 下方可查看评分明细</p>
      </section>

      {/* 指标卡 */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard title="年化波动率" value={pct(m.annualVol)} hint="收益的波动幅度，越高越颠簸" />
        <MetricCard title="最大回撤" value={pct(m.maxDrawdown)} hint="窗口内从峰值跌到谷底的幅度" />
        <MetricCard title="VaR（95%，单日）" value={pct(m.var95Pct)} hint={`历史亏损阈值约 ${usd(m.var95Usd)}，实际损失可能更高`} />
        <MetricCard title="持仓集中度" value={pct(m.topWeight)} hint={`第一大持仓占比 · HHI ${m.hhi.toFixed(3)}`} />
      </section>
      <p className="text-sm text-slate-500">
        基准对照：组合波动率 ≈ 恒生指数的 <b>{m.benchmarkVolMultiple.hsi.toFixed(2)}×</b>
        、标普500 的 <b>{m.benchmarkVolMultiple.spx.toFixed(2)}×</b>。
      </p>

      <details className="panel">
        <summary className="cursor-pointer font-semibold">评分明细与权重</summary>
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

      {/* 压力情景 */}
      <section>
        <h2 className="text-lg font-semibold text-slate-900">压力情景 · 估算损失</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {engine.scenarios.map((s) => (
            <div key={s.name} className="rounded-2xl border border-red-100 bg-red-50 p-5">
              <p className="text-sm font-medium text-red-700">{s.name}</p>
              <p className="mt-2 text-2xl font-bold text-red-600">{pct(s.lossPct)}</p>
              <p className="text-sm text-red-500">≈ {usd(s.lossUsd)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 相关性 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">资产相关性</h2>
        <div className="mt-4">
          <Heatmap symbols={engine.correlation.symbols} matrix={engine.correlation.matrix} />
        </div>
      </section>

      {/* AI 报告 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">风险解读</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500">
            {ai.source === "llm" ? "AI 撰写 · 数字已校验" : "规则模板"}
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

      {/* 方法论脚注 */}
      <section className="rounded-2xl bg-slate-100 p-5 text-xs leading-relaxed text-slate-500">
        <p className="font-semibold text-slate-600">方法论与局限</p>
        <p className="mt-1">
          波动率＝对齐日收益标准差年化（含股票组合 √252，纯加密组合 √365）；VaR(95%)＝历史模拟法，取组合日收益 5% 分位；
          相关性＝皮尔逊相关矩阵；压力情景借用真实历史窗口：2008 级股灾（2007-10~2009-03）、2022 币灾（2022 全年）、
          主导资产腰斩（最大持仓 -50%，其余按相关性×波动率比联动）。局限：缺少 2008 数据的资产，按规则直接套用其 2022 真实收益；
          线性联动是简化假设；历史表现不代表未来。
        </p>

      </section>

      {/* AI 声明区 */}
      <details
        className="rounded-2xl border border-slate-200 bg-white px-5 py-4"
        onToggle={(e) => {
          if ((e.target as HTMLDetailsElement).open) track("ai_disclosure_open");
        }}
      >
        <summary className="cursor-pointer text-sm font-medium text-slate-600">AI 与数据来源声明</summary>
        <div className="mt-3 space-y-2 text-sm text-slate-600">
          <p>股票和指数来自 Yahoo Finance，加密资产来自 Binance。行情不可用时使用内置快照。数字由计算引擎产生，AI 仅负责解释。</p>
          <p>
            系统核对 AI 文本中的数字，校验失败时可回退到规则模板。请以指标和评分明细为准。
          </p>
        </div>
      </details>
      <p className="text-center text-sm text-slate-600">本报告为风险教育内容，不构成投资建议。</p>
    </div>
  );
}

function MetricCard({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{title}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{hint}</p>
    </div>
  );
}
