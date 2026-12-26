"use client";

import { useRouter } from "next/navigation";
import { track } from "@/lib/analytics";

export default function Home() {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-12">
      <section className="hero relative isolate overflow-hidden rounded-3xl bg-[#093e38] px-6 py-12 text-white sm:px-12 sm:py-20">
        <svg aria-hidden="true" className="pointer-events-none absolute -right-32 -top-20 -z-10 w-[520px] opacity-20 sm:opacity-40 lg:opacity-90" viewBox="0 0 540 600" fill="none">
          {Array.from({length: 35}, (_, i) => (
            <path key={i} transform={`rotate(${i * 3} 270 300) translate(${i * 4} ${i * 4}) scale(${1 - i * .014})`}
              stroke={i % 6 === 0 ? "#dbffc9" : "#62dabb"} strokeWidth={i % 6 === 0 ? 2 : 1}
              d="M270 36 C388 36 544 180 491 312 S378 564 226 548 S118 412 56 322 S152 36 270 36Z" />
          ))}
        </svg>
        <p className="mb-6 text-sm tracking-widest text-emerald-200">港股　/　美股　/　加密资产</p>
        <h1 className="text-4xl font-bold leading-tight sm:text-6xl">你的组合，<br />风险集中在哪？</h1>
        <p className="mt-6 max-w-md leading-7 text-white">填入持仓市值，看看哪些资产经常一起涨跌，以及在市场剧烈波动时，组合可能承受多大损失。</p>
        <div className="mt-9 flex flex-col gap-3 sm:flex-row">
          <a href="/check" className="rounded-xl bg-[#c1f5bf] px-6 py-3.5 text-center font-semibold text-emerald-950 hover:bg-white">输入我的持仓 →</a>
          <button onClick={() => { track("example_click"); router.push("/check?example=1"); }}
            className="rounded-xl border border-emerald-100 bg-[#14554d] px-6 py-3.5 font-semibold text-white hover:bg-[#226a60]">一键体检示例组合</button>
        </div>
      </section>
      <section className="mt-7 grid gap-5 sm:grid-cols-3">
        {[
          ["波动归因", "对照持仓占比和波动贡献，看清哪些资产影响最大。"],
          ["模拟实验室", "调整权重，自定义各项资产的涨跌幅，对照两组压力测试结果。"],
          ["组合管理", "为方案命名，保存本机风险基线，下次体检对照变化。"],
        ].map(([title, copy]) => (
          <div key={title} className="border-t border-emerald-900/20 pt-4">
            <h2 className="font-semibold text-emerald-950">{title}</h2>
            <p className="mt-1 leading-7 text-slate-800">{copy}</p>
          </div>
        ))}
      </section>
      <footer className="mt-8 border-t border-emerald-900/20 pt-5 text-sm leading-6 text-slate-800">
        <p><strong>持仓隐私</strong>　服务器根据资产代码和市值计算风险。公开网页版使用内置规则生成解读，不调用 AI 模型。</p>
        <p className="mt-2"><strong>风险提示</strong>　本工具仅用于风险教育，不构成投资建议。历史表现不代表未来。</p>
      </footer>
    </main>
  );
}
