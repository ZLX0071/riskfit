import Link from "next/link";
import LegacyShareCard from "@/components/LegacyShareCard";

export const metadata = { title: "RiskFit · 分享卡片" };

// Keep the page static. Reading searchParams on the server would serialize
// the original monetary query into Next's HTML and hydration payload.
export default function SharePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 py-8">
      <LegacyShareCard />
      <Link href="/" className="mt-3 text-sm text-emerald-800 hover:underline">去测我的组合 →</Link>
    </main>
  );
}
