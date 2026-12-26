import type { Metadata } from "next";
import PrivateAnalytics from "@/components/PrivateAnalytics";
import "./globals.css";

export const metadata: Metadata = {
  referrer: "no-referrer",
  title: "RiskFit · 组合风险体检台",
  description:
    "输入持仓组合，获取一份说人话的风险体检报告（风险教育用途，不构成投资建议）",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="mx-auto flex max-w-5xl items-center justify-between px-4 pt-6 sm:px-6">
          <a href="/" className="flex items-center gap-2 text-xl font-bold text-emerald-950">
            <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
              <rect width="34" height="34" rx="10" fill="#093e38"/>
              <path d="M5 18H11L15 10L20 24L24 16H29" stroke="#c1f5bf" strokeWidth="2.5" fill="none"/>
            </svg>
            RiskFit
          </a>
          <span className="text-sm text-slate-600">组合风险体检台</span>
        </header>
        {children}
        <PrivateAnalytics />
      </body>
    </html>
  );
}
