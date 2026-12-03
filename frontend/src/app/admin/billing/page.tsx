"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, X } from "lucide-react";
import { AnimatedModalShell } from "@/components/motion/AnimatedModalShell";
import {
  billingDate, formatVnd, orderLabel, planLabel, readAdminBilling, type AdminBilling, type BillingOrder,
} from "@/lib/billing";

const button = "rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium disabled:opacity-50";
const validId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export default function AdminBillingPage() {
  return <Suspense fallback={<p role="status">Đang tải giao dịch…</p>}><AdminTransactions /></Suspense>;
}

function AdminTransactions() {
  const search = useSearchParams();
  const requested = search.get("order");
  const id = requested && validId.test(requested) ? requested : null;
  const [data, setData] = useState<AdminBilling>();
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [chosen, setChosen] = useState<BillingOrder>();

  useEffect(() => {
    let current = true;
    void readAdminBilling(page, id).then(next => {
      if (!current) return;
      setData(next);
      setChosen(next.selected);
      setStatus("ready");
    }).catch(() => { if (current) setStatus("error"); });
    return () => { current = false; };
  }, [page, id, reload]);

  return (
    <div className="min-h-screen bg-[var(--surface)] text-[var(--text-primary)]">
      <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8" aria-busy={status === "loading"}>
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
          <Link href="/admin" className="inline-flex items-center gap-1 hover:text-[var(--primary)]">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại Tổng quan Quản trị</span>
          </Link>
        </div>
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-soft)] pb-5">
          <div>
            <h1 className="text-2xl font-bold text-[var(--heading)]">Giao dịch gói tài khoản</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">Theo dõi kết quả thanh toán MoMo Test và trạng thái kích hoạt của từng đơn.</p>
          </div>
          <button className={button} disabled={status === "loading"} onClick={() => { setStatus("loading"); setReload(n => n + 1); }}>Làm mới</button>
        </header>
        {status === "loading" && <p role="status" className="text-sm text-[var(--text-secondary)]">Đang tải giao dịch…</p>}
        {status === "error" && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Không tải được giao dịch. Vui lòng thử lại.</p>}
        {status === "ready" && id && !data?.selected && <p role="status" className="text-sm text-[var(--text-secondary)]">Không tìm thấy giao dịch trong thông báo.</p>}

        <AnimatedModalShell
          isOpen={Boolean(chosen)}
          onRequestClose={() => setChosen(undefined)}
          titleId="billing-order-detail-title"
          panelClassName="w-full max-w-2xl max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl"
        >
          {chosen && (
            <>
              <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[var(--border-soft)] px-6 py-4">
                <h2 id="billing-order-detail-title" className="text-base font-bold text-[var(--heading)]">
                  Chi tiết đơn · {planLabel(chosen.plan_code)}
                </h2>
                <button
                  type="button"
                  onClick={() => setChosen(undefined)}
                  aria-label="Đóng hộp thoại"
                  className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--heading)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4">
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {[
                    ["Trạng thái", adminLabel(chosen)],
                    ["Người mua", [chosen.email, chosen.company_name].filter(Boolean).join(" · ")],
                    ["Mã đơn", chosen.id],
                    ["Nguồn", chosen.provider === "MOMO_SANDBOX" ? "Sandbox MoMo" : chosen.provider],
                    ["Số tiền và kỳ hạn", `${formatVnd(chosen.amount_vnd)} · ${chosen.duration_days} ngày`],
                    ["Mã giao dịch MoMo", chosen.provider_transaction_id ?? "—"],
                    ["Mã kết quả MoMo", chosen.provider_result_code ?? "—"],
                    ["Xác minh lúc", billingDate(chosen.paid_at)],
                    ["Kích hoạt lúc", billingDate(chosen.activated_at)],
                    ["Hiệu lực từ", billingDate(chosen.starts_at)],
                    ["Hiệu lực đến", billingDate(chosen.ends_at)],
                  ].map(([label, value]) => <div key={label}><dt className="font-semibold text-[var(--text-secondary)]">{label}</dt><dd className="break-all text-[var(--heading)]">{value}</dd></div>)}
                </dl>
              </div>
              <div className="shrink-0 flex justify-end border-t border-[var(--border-soft)] px-6 py-3.5">
                <button type="button" className={button} onClick={() => setChosen(undefined)}>Đóng</button>
              </div>
            </>
          )}
        </AnimatedModalShell>
      {data && (
        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="font-semibold text-[var(--heading)]">Danh sách giao dịch</h2>
          {data.orders.length > 0 ? <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--surface-secondary)]"><tr>
                {["Mã đơn", "Người mua", "Gói", "Nguồn", "Số tiền", "Trạng thái", "Chi tiết"].map(label => <th key={label} className="px-3 py-2" scope="col">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.orders.map(order => <tr key={order.id}>
                  <td className="px-3 py-3 font-mono text-xs text-[var(--text-secondary)]" title={order.id}>#{order.id.slice(0, 8)}</td>
                  <td className="px-3 py-3"><p>{order.company_name || order.email}</p><p className="text-xs">{billingDate(order.created_at)}</p></td>
                  <td className="px-3 py-3">{planLabel(order.plan_code)}</td>
                  <td className="px-3 py-3 text-xs">{order.provider === "MOMO_SANDBOX" ? "Sandbox MoMo" : order.provider}</td>
                  <td className="whitespace-nowrap px-3 py-3">{formatVnd(order.amount_vnd)}</td>
                  <td className="px-3 py-3">{adminLabel(order)}</td>
                  <td className="px-3 py-3"><button className="whitespace-nowrap font-semibold text-[var(--primary)] underline"
                    onClick={() => setChosen(order)}>Xem đơn</button></td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p>Chưa có giao dịch.</p>}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button className={button} disabled={!page || status === "loading"} onClick={() => { setStatus("loading"); setPage(p => p - 1); }}>Trang trước</button>
            <span>Trang {page + 1}</span>
            <button className={button} disabled={!data.hasMore || status === "loading"} onClick={() => { setStatus("loading"); setPage(p => p + 1); }}>Trang sau</button>
          </div>
        </section>
      )}
      {data && data.legacy.length > 0 && <details className="rounded-xl border border-[var(--border)] p-4 text-sm">
        <summary className="cursor-pointer font-medium">Yêu cầu nâng cấp trước đây (dữ liệu mô phỏng cũ)</summary>
        <ul className="mt-2 space-y-1">{data.legacy.map(order => <li key={order.id}>{order.email} · {billingDate(order.created_at)} · {order.id}</li>)}</ul>
      </details>}
      </main>
    </div>
  );
}

function adminLabel(order: BillingOrder) {
  return order.provider === "MOMO_SANDBOX" && order.state === "PAID"
    ? "Đã xác minh · Chờ người mua kích hoạt"
    : orderLabel(order);
}
