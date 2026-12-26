import Link from "next/link";
import QRCode from "qrcode";
import { decodePositions } from "@/lib/share-url";
import ShareCard from "@/components/ShareCard";
import { normalizePositions } from "@/lib/api/positions";
import { gatherEngineInputs } from "@/lib/api/engine-inputs";
import { resolveSeries } from "@/lib/data/resolver";
import { composeFromSeries } from "@/lib/engine";
import { buildCardData } from "@/lib/share-card";

export const metadata = { title: "RiskFit · 分享卡片" };


export default async function SharePage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string }>;
}) {
  const { p } = await searchParams;
  const norm = normalizePositions(decodePositions(p ?? null));

  if (!norm.ok) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-slate-500">分享链接无效或已过期</p>
        <Link href="/" className="rounded-full bg-emerald-600 px-6 py-3 font-semibold text-white">
          去测我的组合
        </Link>
      </main>
    );
  }

  let card;
  try {
    const inputs = await gatherEngineInputs(norm.positions, resolveSeries);
    const engine = composeFromSeries(norm.positions, inputs.seriesBySymbol, inputs.benchmarks, inputs.stressReturns);
    engine.dataMode = inputs.dataMode;
    card = buildCardData(engine);
  } catch {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-slate-500">数据暂时不可用，请稍后再试</p>
        <Link href="/" className="rounded-full bg-emerald-600 px-6 py-3 font-semibold text-white">
          返回首页
        </Link>
      </main>
    );
  }

  const qr = await QRCode.toDataURL(card.shareUrl, { margin: 1, width: 240 });

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 py-8">
      <ShareCard card={card} qr={qr} />
      <Link href="/" className="mt-3 text-xs text-slate-400 hover:text-emerald-600">
        我也要测 → riskfit
      </Link>
    </main>
  );
}
