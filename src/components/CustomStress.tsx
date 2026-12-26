"use client";

import { useState } from "react";
import { findAsset } from "@/lib/assets";
import { customStress, displayedDifference, parseShock, shockExplanation, signedShock } from "@/lib/engine/custom-stress";
import { pct, type Breakdown } from "./RiskBreakdown";

function toggleSign(raw: string) {
  const value = raw.normalize("NFKC").trim().replace(/^−/, "-");
  return value.startsWith("-") ? value.slice(1) : "-" + value.replace(/^\+/, "");
}

export default function CustomStress({original, trial}: {original: Breakdown; trial: Breakdown}) {
  const [open, setOpen] = useState(false);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const shocks: Record<string, number> = {};
  const invalid: string[] = [];
  for (const {symbol} of original) {
    const units = parseShock(inputs[symbol] ?? "0");
    if (units === null) invalid.push(symbol);
    else shocks[symbol] = units;
  }
  const result = invalid.length ? null : customStress(original, trial, shocks);
  const active = Object.values(shocks).some(value => value !== 0);
  const mixed = original.some(r => findAsset(r.symbol)?.type === "CRYPTO") &&
    original.some(r => findAsset(r.symbol)?.type !== "CRYPTO");
  const difference = result && displayedDifference(result.original, result.trial);
  const summary = result && [
    ["原组合", signedShock(result.original) + "%"],
    ["模拟组合", signedShock(result.trial) + "%"],
    ["模拟减原组合", difference + " 个百分点"],
  ];

  function fill(stock: string, crypto = stock) {
    setInputs(Object.fromEntries(original.map(({symbol}) =>
      [symbol, findAsset(symbol)?.type === "CRYPTO" ? crypto : stock])));
  }

  return <section aria-label="自定义压力测试" className="panel print:hidden">
    <button type="button" aria-expanded={open} aria-controls="custom-shocks"
      className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 text-left"
      onClick={() => setOpen(!open)}>
      <span className="text-lg font-semibold">自定义压力测试</span>
      <span className="rounded-full bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
        {open ? "收起 ↑" : "设置涨跌幅 ↓"}
      </span>
    </button>
    {!open && <p className="mt-1 text-sm leading-6 text-slate-600">
      {!result ? "有未完成的输入，请展开检查。" : active
        ? `原组合 ${summary?.[0][1]} · 模拟组合 ${summary?.[1][1]}。展开查看假设。`
        : "如果每项资产同时涨跌，原组合和模拟组合会相差多少？"}
    </p>}
    <div id="custom-shocks" hidden={!open}>
      <p id="shock-help" className="mt-2 text-sm leading-6 text-slate-600">
        每项输入 −100% 至 +100%，最多两位小数。输入 −5 表示下跌 5%，输入 0 表示不变。调整下方权重时自动重算，恢复权重也会保留涨跌假设。
      </p>
      <div className="my-3 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="min-h-11 rounded-xl border border-emerald-900/20 px-3 text-emerald-900 hover:bg-emerald-50"
          onClick={() => fill("-10")}>全部跌 10%</button>
        {mixed && <button type="button" className="min-h-11 rounded-xl border border-emerald-900/20 px-3 text-emerald-900 hover:bg-emerald-50"
          onClick={() => fill("-10","-30")}>股票跌 10% · 加密资产跌 30%</button>}
        <button type="button" className="min-h-11 px-2 font-semibold text-emerald-900 underline underline-offset-4 sm:ml-auto"
          onClick={() => setInputs({})}>清零涨跌幅</button>
      </div>
      <div role="status" aria-label="压力测试结果" className="rounded-2xl bg-[#093e38] p-4 text-white">
        {summary ? <>
        <dl className="grid grid-cols-2 gap-y-3 sm:grid-cols-3">
          {summary.map(([title, value], i) => <div key={title} className={i === 2
            ? "col-span-2 border-t border-white/20 pt-3 sm:col-span-1 sm:border-0 sm:pt-0" : ""}>
            <dt className="text-xs text-emerald-100">{title}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
          </div>)}
        </dl>
        {active && result && <p className="mt-3 border-t border-white/20 pt-2 text-xs leading-5 text-emerald-100">
          {shockExplanation(result.original, result.trial)}
        </p>}
        </> : <p>{invalid.length ? invalid.join("、") + " 的涨跌幅无效，请检查范围和小数位数。" : "两组权重无法匹配，请重新体检。"}</p>}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(275px,1fr))]">
        {original.map(({symbol, weight}, i) => {
          const raw = inputs[symbol] ?? "0";
          const entry = result?.rows[i];
          const bad = !Object.hasOwn(shocks, symbol);
          return <div key={symbol} className="min-w-0 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={"shock-"+symbol} className="font-semibold">{symbol}
                <span className="block text-xs font-normal text-slate-600">{findAsset(symbol)?.name}</span>
              </label>
              <div className="flex items-center gap-1">
                <button type="button" className="min-h-11 min-w-11 rounded-lg bg-emerald-50 text-lg font-semibold text-emerald-900"
                  aria-label={symbol+" 切换正负"} onClick={() => setInputs({...inputs,[symbol]:toggleSign(raw)})}>±</button>
                <input id={"shock-"+symbol} aria-label={symbol+" 涨跌幅（%）"} type="text" inputMode="decimal"
                  autoComplete="off" aria-invalid={bad} aria-describedby="shock-help" value={raw}
                  className="w-24 text-right text-base tabular-nums aria-invalid:outline-2 aria-invalid:outline-red-700"
                  onFocus={event => event.currentTarget.select()}
                  onChange={event => setInputs({...inputs,[symbol]:event.target.value})} />
                <span aria-hidden="true" className={/[%％]\s*$/.test(raw) ? "invisible" : ""}>%</span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs leading-5 text-slate-600">
              <div>原权重 {pct(weight)}<strong className="block text-sm text-slate-900">贡献 {entry ? signedShock(entry.original) : "—"}</strong></div>
              <div>模拟权重 {pct(trial[i].weight)}<strong className="block text-sm text-emerald-900">贡献 {entry ? signedShock(entry.trial) : "—"}</strong></div>
            </div>
            {bad && <p className="mt-1 text-xs text-red-800">请输入 −100 至 +100 之间的数值，最多两位小数。</p>}
          </div>;
        })}
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-600">每项贡献（百分点）＝ 权重 × 假设涨跌幅。按完整精度加总，单项显示可能有尾差。两组差值按显示结果计算。</p>
      <p className="text-xs leading-5 text-slate-600">仅模拟一次同步涨跌，不推算联动、交易成本或发生概率。假设仅在本次报告内有效，不进入基线或分享卡。</p>
    </div>
  </section>;
}
