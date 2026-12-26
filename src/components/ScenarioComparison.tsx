import type { EngineOutput } from "@/lib/types";
import { modeLabel, type Baseline } from "./scenario-baseline";

type Scenario = EngineOutput["scenarios"][number];

const notes: Record<string, string> = {
  "2008级股灾": "按当前持仓权重重放 2007 年 10 月至 2009 年 3 月的市场变化。缺少该段行情的资产以 2022 年收益代替。",
  "2022币灾": "把每项资产在 2022 年的实际涨跌按持仓权重合并。股票也按各自当年的表现计算。",
  "主导资产腰斩": "假设最大持仓下跌一半，按相关性和波动率比例估算其他资产的联动。真实市场可能偏离这种线性假设。",
};

function Loss({ value, original = false }: { value: number; original?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-1">
        <span className="text-sm text-slate-600">{original ? "原组合" : "当前组合"}</span>
        <strong className="text-lg">{(value * 100).toFixed(2)}%</strong>
      </div>
      <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={original ? "h-full bg-slate-500" : "h-full bg-rose-600"}
          style={{ transform: `scaleX(${value})`, transformOrigin: "left" }} />
      </div>
    </div>
  );
}

interface Props {
  leader: string;
  scenarios: Scenario[];
  baseline: Baseline | null;
  ratioOnly: boolean;
  onCompare: () => void;
  onClear: () => void;
}

export default function ScenarioComparison({ leader, scenarios, baseline, ratioOnly, onCompare, onClear }: Props) {
  return (
    <section className="panel scroll-mt-4" id="scenarios" aria-labelledby="scenario-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="scenario-title">压力情景 · 估算损失</h2>
        {baseline && <button className="py-2 text-sm font-semibold text-emerald-800" onClick={onClear}>结束比较</button>}
      </div>
      <p className="mt-1 text-sm leading-6 text-slate-700">
        横条越长，损失占组合市值的比例越高。情景彼此独立，不能把损失相加。
      </p>
      {baseline && (
        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">
          <p><strong>原组合</strong>　{baseline.symbols.join(" · ")}</p>
          <p>{modeLabel[baseline.dataMode]} {baseline.sample && (
            <span className="inline-block">{baseline.sample.start} 至 {baseline.sample.end}</span>
          )}</p>
          <p>只比较损失比例。{!ratioOnly && "美元金额仅对应当前组合。"}样本或行情来源变化也会影响结果。</p>
        </div>
      )}
      <div className="mt-3 divide-y divide-slate-200">
        {scenarios.map(s => {
          const previous = baseline?.scenarios.find(item => item.name === s.name);
          const halving = s.name === "主导资产腰斩";
          const changed = halving && baseline && baseline.leader !== leader;
          return (
            <article key={s.name} className="grid items-center gap-2 py-4 sm:grid-cols-[12rem_1fr] sm:gap-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 sm:block">
                <h3 className="font-semibold">{s.name}</h3>
                {!ratioOnly && <p className="text-sm text-slate-600 break-all">{baseline && "当前"}约 ${s.lossUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}</p>}
              </div>
              <div className={baseline && !changed ? "grid grid-cols-2 gap-4" : ""}>
                {halving && <p className="col-span-full mb-1 text-sm text-slate-700">当前冲击对象 · {leader}</p>}
                {changed && <p className="mb-2 text-sm text-amber-900">原组合冲击对象为 {baseline.leader}，与当前不同，仅展示当前损失。</p>}
                {baseline && !changed && (previous ? <Loss original value={previous.lossPct} /> : <span>无可比数据</span>)}
                <Loss value={s.lossPct} />
              </div>
              {notes[s.name] && (
                <details className="text-sm leading-6 text-slate-700 sm:col-span-2">
                  <summary className="w-fit py-1 text-emerald-800">如何估算<span className="sr-only">{s.name}</span></summary>
                  <p className="mt-1">{notes[s.name]}</p>
                </details>
              )}
            </article>
          );
        })}
      </div>
      <button className="primary w-full sm:w-auto sm:px-6" onClick={onCompare}>
        {baseline ? "以当前组合为新基准并修改" : "保留情景并修改持仓"}
      </button>
      <p className="mt-2 text-sm text-slate-600">再次体检后可对照损失比例。比较只在本页保留，刷新后清除。</p>
    </section>
  );
}
