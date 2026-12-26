"use client";

import { displayUnits, FULL } from "@/lib/engine/weights";
import { useEffect, useState } from "react";
import { withPlanLock, planWriteError, deletePlan, LESSONS, LIBRARY_KEY, readPlans, renamePlan, savePlan, samePlan, type Allocation, type Plan } from "@/lib/portfolio-library";

import { captureHistory } from "@/lib/engine/history";
import type { EngineOutput, SimulationData } from "@/lib/types";
import LibraryBackup from "./LibraryBackup";
import HistoryComparison from "./HistoryComparison";

const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });

function composition(rows: Allocation) {
  const units = displayUnits(rows.map(row => row.weight));
  return rows.map(({ symbol }, i) => symbol + " " + (units[i] === 0 ? "<0.01%" : percent.format(units[i] / FULL))).join(" · ");
}

function usePlans() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [warning, setWarning] = useState("");

  useEffect(() => {
    function refresh(event?: StorageEvent) {
      if (event?.key && event.key !== LIBRARY_KEY) return;
      try {
        const library = readPlans(window.localStorage);
        setPlans(library.records);
        setWarning(library.damaged ? "已跳过损坏的本机方案或基线。" : "");
      } catch {
        setPlans([]);
        setWarning("无法读取本机方案，仍可使用教学组合或手动输入。");
      }
    }
    refresh();
    window.addEventListener("storage", refresh);
    const local = () => refresh();
    window.addEventListener("plans-changed", local);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("plans-changed", local);
    };
  }, []);

  return { plans, warning, setWarning };
}

function refreshPlans() {
  window.dispatchEvent(new Event("plans-changed"));
}

export function PortfolioLibrary({ onLoad }: { onLoad: (rows: Allocation) => void }) {
  const { plans, warning, setWarning } = usePlans();
  const [editing, setEditing] = useState<Plan | null>(null);
  const [draft, setDraft] = useState("");

  async function rename() {
    if (!editing) return;
    try {
      const result = await withPlanLock(localStorage, editing, () => renamePlan(localStorage, editing.rows, draft));
      if (result !== "saved") {
        setWarning({
          invalid: "请用不超过 24 个字符的中文、字母、数字、空格、短横线或下划线。需含文字，避免长串数字。",
          duplicate: "已有同名方案，请换个名称。",
          missing: "方案已删除，请刷新。",
        }[result]);
        return;
      }
      setEditing(null);
      refreshPlans();
    } catch (error) {
      setWarning(planWriteError(error, "未能命名，请检查本机存储权限或空间。"));
    }
  }

  async function remove(plan: Plan) {
    if (plan.history.length && !confirm("删除方案和全部历史基线？此操作无法撤销。")) return;
    try {
      await withPlanLock(localStorage, plan, () => deletePlan(localStorage, plan.rows, plan));
      refreshPlans();
    } catch (error) {
      setWarning(planWriteError(error, "删除失败，请刷新核对方案并检查存储权限。"));
    }
  }

  return (
    <section className="panel" aria-label="组合方案">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2>教学组合</h2>
        <p className="text-sm text-slate-600">选择一组权重进行模拟，仅供学习。</p>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {LESSONS.map(({ title, rows }) => (
          <button type="button" key={title} onClick={() => onLoad(rows)}
            className="rounded-xl border border-emerald-900/15 bg-emerald-50/50 px-3 py-2.5 text-left text-sm transition hover:border-emerald-700">
            <span className="flex justify-between font-semibold text-emerald-900">{title}<span aria-hidden="true">→</span></span>
            <span className="mt-1 block text-xs leading-5 text-slate-600">{composition(rows)}</span>
          </button>
        ))}
      </div>
      {plans.length > 0 && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <h3 className="text-sm font-semibold">本机方案 · 仅恢复权重</h3>
          <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto p-1">
            {plans.map((plan, index) => (
              <li key={JSON.stringify(plan.rows)} className="py-2 text-sm">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => onLoad(plan.rows)}
                    className="min-h-11 min-w-0 flex-1 text-left hover:underline">
                    <span className="block break-all font-semibold text-emerald-800">
                      <span>载入方案 {index + 1}</span>{plan.name && " · " + plan.name}
                    </span>
                    <span className="text-xs leading-5 text-slate-600">{composition(plan.rows)}</span>
                    {!!plan.history.length && <span className="block text-xs text-emerald-800">
                      {plan.history.length} 条历史基线 · 重新体检后对照
                    </span>}
                  </button>
                  <button type="button" aria-label={`重命名方案 ${index + 1}`} onClick={() => {
                    setDraft(plan.name); setEditing(plan); setWarning("");
                  }} className="min-h-11 shrink-0 text-emerald-800">{plan.name ? "改名" : "命名"}</button>
                  <button type="button" aria-label={`删除方案 ${index + 1}`} onClick={() => remove(plan)}
                    className="min-h-11 min-w-11 text-slate-600 hover:text-red-700">删除</button>
                </div>
                {editing && samePlan(editing.rows, plan.rows) && <div className="mt-2">
                  <p className="mb-1 text-xs text-slate-600">仅保存在本机。请勿填写金额或个人信息。</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <input autoFocus aria-label="方案名称" autoComplete="off" maxLength={24} value={draft}
                      onChange={e => setDraft(e.target.value)} className="min-w-0 flex-1 basis-36"
                      onKeyDown={e => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === "Enter") { e.preventDefault(); rename(); }
                        if (e.key === "Escape") setEditing(null);
                      }} />
                    <button type="button" className="min-h-11 font-semibold text-emerald-800" onClick={() => rename()}>确认命名</button>
                    <button type="button" className="min-h-11" onClick={() => { setEditing(null); setWarning(""); }}>取消</button>
                  </div>
                </div>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <LibraryBackup composition={composition} plans={plans} refresh={refreshPlans} />
      {warning && <p role="status" className="mt-3 text-sm text-amber-900">{warning}</p>}
    </section>
  );
}

export function SavePortfolio({ rows, engine, simulation, simulated = false }: { rows: Allocation; engine: EngineOutput; simulation?: SimulationData; simulated?: boolean }) {
  const { plans, warning } = usePlans();
  const snapshot = captureHistory(engine, simulated);
  const [feedback, setFeedback] = useState<{ key: string; message: string; requires?: "plan" | "history" } | null>(null);
  const key = JSON.stringify(rows.map(({ symbol, weight }) => [symbol, weight]));
  const savedPlan = plans.find(plan => samePlan(plan.rows,rows));
  const savedHistory = savedPlan?.history.some(h => h.generatedAt === snapshot.generatedAt && h.simulated === simulated);
  const relevant = feedback?.key === key && (!feedback.requires ||
    (feedback.requires === "history" ? savedHistory : savedPlan));
  async function save(freeze: boolean) {
    try {
      const expected = savedPlan;
      const status = await withPlanLock(localStorage, expected, () =>
        savePlan(localStorage, rows, freeze ? snapshot : undefined));
      if (status === "saved") refreshPlans();
      setFeedback({ key, requires: status === "invalid" ? undefined : freeze ? "history" : "plan", message: {
        saved: freeze ? "已冻结本次结果，可在持仓页命名。" : "已保存，可在持仓页载入。",
        duplicate: freeze ? "这份基线已保存。" : "这组权重已保存在本机。",
        invalid: "权重无效，无法保存。",
      }[status] });
    } catch (error) {
      setFeedback({ key, message: planWriteError(error, "未能保存，请检查本机存储权限或空间。") });
    }
  }
  return (
    <div className="w-full min-w-0 text-sm print:hidden">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save(false)} className="min-h-11 rounded-xl border border-emerald-800 px-3 font-semibold text-emerald-900 hover:bg-emerald-50">
          保存权重到本机
        </button>
        <button type="button" onClick={() => save(true)} className="min-h-11 rounded-xl bg-emerald-900 px-3 font-semibold text-white hover:bg-emerald-800">
          保存为历史基线
        </button>
      </div>
      <p role="status" className="mt-1 text-xs leading-5 text-slate-600">
        {relevant ? feedback.message : "基线会同时保存权重与风险摘要，供下次对照。仅存本机，不含市值，可在持仓页命名。"}
      </p>
      {warning && <p className="text-amber-900">{warning}</p>}
      {!simulated && <HistoryComparison engine={engine} simulation={simulation} composition={composition} plans={plans} current={snapshot} allocation={rows} refresh={()=>{
        refreshPlans();
        setFeedback({key,message:"已删除这条基线，方案权重仍保留。",requires:"plan"});
      }} />}
    </div>
  );
}
