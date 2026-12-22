"use client";

import { requestConfirmation, notifySuccess } from '@/lib/globalFeedback';
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PlanWorkspace } from "@/components/billing/PlanWorkspace";
import { fetchRecruiterJobs } from "@/lib/api";
import { productRequest } from "@/lib/productApi";
import { billingDate } from "@/lib/billing";
import { Job } from "@/types";
type Service = {
  code: string;
  name: string;
  credit_cost: number;
  boost_days: number;
  cv_views: number;
};
type Wallet = {
  credits: number;
  nextExpiryAt?: string | null;
  expiringLots?: { id: string; remaining_amount: number; expires_at: string }[];
  packages: Service[];
  transactions: {
    id: string;
    delta: number;
    balance_after: number;
    reason: string;
    transaction_type?: string;
    package_code?: string | null;
    job_id?: string | null;
    purchase_promoted_until?: string | null;
    purchase_ai_screening_until?: string | null;
    created_at: string;
  }[];
};
export default function ServicesPage() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<Record<string, string>>({});
  const purchaseLock = useRef(false);
  const load = useCallback(async () => {
    try {
      const [w, j] = await Promise.all([
        productRequest<Wallet>("/recruiter/services"),
        fetchRecruiterJobs(),
      ]);
      setWallet(w);
      setCheckedAt(Date.now());
      setJobs(j.filter((r) => r.status === "PUBLISHED"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được gói dịch vụ.");
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  const buy = async (code: string) => {
    if (purchaseLock.current) return;
    if (!job) {
      setError("Chọn tin tuyển dụng cần đẩy.");
      return;
    }
    if (
      !await requestConfirmation(
        "Xác nhận dùng credit để mua gói dịch vụ cho tin đã chọn?",
      )
    )
      return;
    purchaseLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const key = code + job;
    const requestId =
      pending.current[key] || (pending.current[key] = crypto.randomUUID());
    try {
      await productRequest("/recruiter/services/purchase", {
        requestId,
        packageCode: code,
        jobId: job,
      });
      notifySuccess('Đã kích hoạt gói dịch vụ.');
      delete pending.current[key];
      setNotice(
        "Đã kích hoạt gói: tin được ưu tiên và lượt mở CV đã được cộng.",
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mua gói thất bại.");
    } finally {
      purchaseLock.current = false;
      setBusy(false);
    }
  };
  const selectedJob = jobs.find(item => item.id === job);
  const promotion = selectedJob?.promotedUntil;
  const isPromoted = Boolean(promotion && Date.parse(promotion) > checkedAt);
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <Link href="/recruiter" className="text-sm text-emerald-700">
        ← Không gian tuyển dụng
      </Link>
      <h1 className="text-3xl font-bold">Dịch vụ & Credit</h1>
      <nav className="flex flex-wrap gap-4 text-sm font-medium text-blue-700 dark:text-blue-300" aria-label="Mục dịch vụ">
        <a href="#subscription">Gói doanh nghiệp</a>
        <a href="#credit-wallet">Ví credit</a>
        <a href="#jd-services">Dịch vụ theo JD</a>
      </nav>
      <PlanWorkspace />
      <p className="max-w-3xl text-sm leading-6 text-[var(--text-secondary)]">
        Quản trị viên cấp credit cho doanh nghiệp. Ví credit dùng để mua dịch vụ theo JD, còn MoMo Test dùng để thanh toán gói Pro.
      </p>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      {wallet ? (
        <>
          <section id="credit-wallet" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-5">
            <div>
              <h2 className="font-semibold">Ví credit doanh nghiệp</h2>
              <p className="mt-2 text-3xl font-bold">{wallet.credits} credit</p>
            </div>
            {wallet.expiringLots && wallet.expiringLots.length > 0 && <details className="basis-full text-sm">
              <summary className="cursor-pointer">Credit sắp hết hạn · {billingDate(wallet.nextExpiryAt)}</summary>
              <ul className="mt-2 space-y-1">
                {wallet.expiringLots.map(lot => <li key={lot.id}>{lot.remaining_amount} credit · {billingDate(lot.expires_at)}</li>)}
              </ul>
            </details>}
            <label className="text-sm">
              Tin áp dụng
              <select
                value={job}
                onChange={(e) => setJob(e.target.value)}
                className="ml-3 max-w-72 rounded-xl border bg-white p-3 text-sm"
              >
                <option value="">Chọn tin đang đăng</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </label>
          </section>
          <h2 id="jd-services" className="text-xl font-semibold">Dịch vụ theo từng tin tuyển dụng</h2>
          {jobs.length === 0 && <p className="text-sm">Doanh nghiệp chưa có tin đang đăng để áp dụng gói.</p>}
          {selectedJob && <p className="text-sm">
            {isPromoted ? `Tin đang được ưu tiên đến ${billingDate(promotion)}.` : "Tin không có ưu tiên đang hiệu lực."}{" "}
            {selectedJob.aiScreeningAvailable ? "Sàng lọc AI đang khả dụng." : "Sàng lọc AI chưa khả dụng cho tin này."}
          </p>}
          <div className="grid gap-5 md:grid-cols-3">
            {wallet.packages.map((p) => (
              <section
                key={p.code}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm"
              >
                <h2 className="text-xl font-bold">{p.name}</h2>
                <p className="my-5 text-3xl font-bold text-emerald-700">
                  {p.credit_cost}
                  <span className="ml-2 text-sm font-normal">credit</span>
                </p>
                <p className="text-sm">Ưu tiên tin trong {p.boost_days} ngày</p>
                <p className="mt-3 text-sm">
                  +{p.cv_views} lượt mở CV khác nhau
                </p>
                {wallet.credits < p.credit_cost && <p className="mt-3 text-sm">Thiếu {p.credit_cost - wallet.credits} credit.</p>}
                <button
                  type="button"
                  disabled={busy || wallet.credits < p.credit_cost || !job}
                  onClick={() => void buy(p.code)}
                  className="mt-6 w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-40"
                >
                  {busy ? "Đang xử lý…" : "Kích hoạt gói"}
                </button>
              </section>
            ))}
          </div>
          <section className="rounded-2xl border border-[var(--border)] p-5">
            <h2 className="mb-4 font-bold">Lịch sử credit</h2>
            {!wallet.transactions.length && (
              <p className="text-sm text-slate-500">Chưa có giao dịch.</p>
            )}
            {wallet.transactions.map((t) => (
              <div
                key={t.id}
                className="flex justify-between gap-4 border-t py-3 text-sm"
              >
                <div>
                  <p>{t.reason}</p>
                  {t.package_code && <p className="text-xs">{wallet.packages.find(item => item.code === t.package_code)?.name ?? "Gói theo tin tuyển dụng"}</p>}
                  {t.purchase_promoted_until && <p className="text-xs">Mốc ưu tiên của giao dịch · {billingDate(t.purchase_promoted_until)}</p>}
                  {t.purchase_ai_screening_until && <p className="text-xs">Mốc sàng lọc AI của giao dịch · {billingDate(t.purchase_ai_screening_until)}</p>}
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(t.created_at).toLocaleString("vi-VN")}
                  </p>
                </div>
                <strong
                  className={t.delta > 0 ? "text-emerald-700" : "text-rose-700"}
                >
                  {t.delta > 0 ? "+" : ""}
                  {t.delta} · còn {t.balance_after}
                </strong>
              </div>
            ))}
          </section>
        </>
      ) : (
        <p role="status">{error ? "Chưa tải được dữ liệu ví." : "Đang tải số dư và gói dịch vụ…"}</p>
      )}
    </main>
  );
}
