"use client";

import { useState } from "react";
import { ASSET_CATALOG } from "@/lib/assets";
import { normalizePositions } from "@/lib/api/positions";

export interface Holding {
  symbol: string;
  amountUsd: number | string;
}

interface Props {
  holdings: Holding[];
  onToggle: (symbol: string) => void;
  onAmount: (symbol: string, amount: string) => void;
  onManualAdd: (symbol: string) => string | null;
  onSubmit: () => void;
  error: string | null;
}

const markets = { HK: "港股", US: "美股", CRYPTO: "加密资产" };

export default function PositionEditor({ holdings, onToggle, onAmount, onManualAdd, onSubmit, error }: Props) {
  const selected = new Set(holdings.map(h => h.symbol));
  const result = normalizePositions(holdings);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const full = selected.size >= 8;

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <section className="panel">
        <h2>选择资产</h2>
        {Object.entries(markets).map(([type, name]) => (
          <fieldset key={type} className="mt-5">
            <legend className="mb-2 text-xs font-medium text-slate-600">{name}</legend>
            <div className="grid grid-cols-3 gap-2">
              {ASSET_CATALOG.filter(a => a.type === type).map(a => (
                <button key={a.symbol} aria-pressed={selected.has(a.symbol)}
                  disabled={full && !selected.has(a.symbol)}
                  onClick={() => { onToggle(a.symbol); setMessage(null); }}
                  className="asset">
                  {a.name}<small className="block font-mono">{a.symbol}</small>
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <form className="mt-6 flex gap-2" onSubmit={e => {
          e.preventDefault();
          const msg = onManualAdd(code.trim().toUpperCase());
          setMessage(msg);
          if (!msg) setCode("");
        }}>
          <input aria-label="目录内资产代码" value={code} onChange={e => {setCode(e.target.value); setMessage(null);}}
            placeholder="输入目录内代码，如 AAPL" className="min-w-0 flex-1" />
          <button className="rounded-lg bg-slate-100 px-4 text-sm font-semibold">添加</button>
        </form>
        {message && <p role="alert" className="mt-2 text-sm text-red-700 break-all">{message}</p>}
      </section>
      <section className="panel md:sticky md:top-6">
        <div className="flex items-center justify-between">
          <h2>持仓市值</h2><span aria-live="polite" className="text-sm text-emerald-800">已选 {selected.size} / 8</span>
        </div>
        <p className="mt-2 text-sm text-slate-600">按当前市价折算成美元（USD），可输入小数。</p>
        <div className="my-5 space-y-2">
          {!selected.size && <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-600">选中资产后，在这里填写金额</p>}
          {holdings.map(h => (
            <div key={h.symbol} className="flex items-center gap-2">
              <label htmlFor={h.symbol} className="w-20 shrink-0 font-mono text-sm font-semibold">{h.symbol}</label>
              <span>$</span>
              <input id={h.symbol} aria-label={h.symbol + " 美元市值"} type="number" step="any" min="0" inputMode="decimal"
                className="min-w-0 flex-1 text-right" placeholder="0.00" value={h.amountUsd}
                onChange={e => onAmount(h.symbol, e.target.value)} />
              <button aria-label={"移除 " + h.symbol} onClick={() => {onToggle(h.symbol); setMessage(null);}}
                className="py-3 pl-1 text-sm text-slate-600 hover:text-red-700">移除</button>
            </div>
          ))}
        </div>
        {full && <p className="mb-3 text-sm">已达上限，移除后可更换资产。</p>}
        {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button className="primary w-full" onClick={onSubmit} disabled={!result.ok}>开始体检 →</button>
        <p className="mt-3 text-center text-sm text-slate-600" aria-live="polite">
          {result.ok ? "本报告为风险教育内容，不构成投资建议" : result.error}
        </p>
      </section>
    </div>
  );
}
