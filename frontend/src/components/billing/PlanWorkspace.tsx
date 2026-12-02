"use client";

import { ArrowUpRight, CheckCircle2, QrCode } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { fetchCVQuota } from "@/lib/api";
import type { CVQuota } from "@/types";
import {
  billingDate, confirmPlan, createOrder, formatVnd, openPayment, orderLabel, planLabel,
  readBilling, readOrder, reconcilePayment, sandboxProblems, type BillingDashboard, type BillingOrder,
} from "@/lib/billing";

const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 font-semibold text-white disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 font-medium disabled:opacity-50";
const validId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const pending = (o: BillingOrder) => o.provider === "MOMO_SANDBOX" && ["PENDING_PAYMENT", "PAID"].includes(o.state);

export function PlanWorkspace() {
  const { user } = useAuth();
  return user ? <PlanWorkspaceContent key={user.id} /> : null;
}

function PlanWorkspaceContent() {
  const [data, setData] = useState<BillingDashboard>();
  const [quota, setQuota] = useState<CVQuota>();
  const [detail, setDetail] = useState<BillingOrder>();
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestId = useRef<string>(null);
  const actionLock = useRef(false);

  const load = useCallback(async () => {
    const next = await readBilling();
    setData(next);
    if (next.plans.some(plan => plan.code === "CANDIDATE_STANDARD")) {
      try { setQuota(await fetchCVQuota()); }
      catch { setQuota(undefined); }
    }
    return next;
  }, []);

  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      void load().then(async next => {
        const fromUrl = new URLSearchParams(window.location.search).get("order");
        const active = next.orders.find(order => pending(order) && order.user_id === next.userId);
        const id = fromUrl && validId.test(fromUrl) ? fromUrl : active?.id;
        if (!current || !id) return;
        try {
          const order = await readOrder(id);
          if (current) setDetail(order);
        } catch {
          if (current) setError("Không mở được chi tiết đơn. Hãy thử lại từ lịch sử giao dịch.");
        }
      }).catch(() => { if (current) setError("Không tải được thông tin gói."); });
    }, 0);
    return () => { current = false; window.clearTimeout(timer); };
  }, [load]);

  const pollId = detail?.state === "PENDING_PAYMENT" && detail.pay_url ? detail.id : null;
  useEffect(() => {
    if (!pollId || busy) return;
    let current = true;
    let timer: number;
    let failures = 0;
    const poll = async () => {
      try {
        const order = await readOrder(pollId, false);
        if (!current) return;
        failures = 0;
        setPollError(false);
        setDetail(previous => order.state === "PENDING_PAYMENT" && order.pay_url
          ? {...order, qr_image: previous?.qr_image} : order);
        if (order.state !== "PENDING_PAYMENT") {
          await load();
          return;
        }
      } catch {
        if (current) { failures++; setPollError(true); }
      }
      if (current) timer = window.setTimeout(poll, Math.min(20000, 4000 * (1 + failures)));
    };
    timer = window.setTimeout(poll, 4000);
    return () => { current = false; window.clearTimeout(timer); };
  }, [pollId, busy, load]);

  async function run(action: () => Promise<void>, message: string) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    setPollError(false);
    try { await action(); }
    catch { setError(message); }
    finally { setBusy(false); actionLock.current = false; }
  }

  const open = detail && pending(detail) ? detail : data?.orders.find(o => pending(o) && o.id !== detail?.id);
  const sandboxStatus = data?.sandboxStatus;
  const unlimited = data?.current.effective_plan === "PRO" && !data.current.expires_at;
  const displayed = detail ?? open;
  const isOwner = displayed?.user_id === data?.userId;
  const start = (id: string) => run(async () => {
    setDetail(await openPayment(id));
    await load();
  }, "Chưa mở được MoMo Test. Hãy thử mở lại đơn này.");

  return (
    <section className="space-y-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6" aria-busy={busy}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--heading)]">Gói tài khoản</h2>
          {data && <p className="mt-1 text-sm">Đang dùng <strong>{data.current.effective_plan === "PRO" ? "Pro" : "Standard"}</strong>
            {data.current.effective_plan === "PRO" && (data.current.expires_at
              ? ` · Có hiệu lực đến ${billingDate(data.current.expires_at)}` : " · Không giới hạn thời gian")}
            {quota && ` · ${quota.currentCount}/${quota.maxLimit} CV`}
          </p>}
        </div>
        <button className={secondary} type="button" disabled={busy} onClick={() => void run(async () => {
          const next = await load();
          const id = detail?.id || next.orders.find(o => pending(o) && o.user_id === next.userId)?.id;
          if (id) setDetail(await readOrder(id));
        }, "Không tải được trạng thái mới nhất.")}>Làm mới</button>
      </header>
      {busy && <p className="text-sm" role="status">Đang xử lý yêu cầu…</p>}
      {error && <p role="alert" className="rounded-lg bg-[var(--surface-secondary)] p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      {!data && !error && <p role="status">Đang tải gói tài khoản…</p>}
      {data && <>
        {displayed && <article className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 font-semibold text-[var(--heading)]">
                {displayed.state === "PAID" || displayed.state === "ACTIVATED" ? <CheckCircle2 size={19} /> : <QrCode size={19} />}
                {orderLabel(displayed)}
              </h3>
              <p className="mt-1 text-sm">{planLabel(displayed.plan_code)} · {displayed.duration_days} ngày · {formatVnd(displayed.amount_vnd)}</p>
            </div>
            {open && open.id !== displayed.id && open.user_id === data.userId &&
              <button className={secondary} disabled={busy} onClick={() => void run(async () => {
                setDetail(await readOrder(open.id));
              }, "Không tải được đơn đang xử lý.")}>Mở đơn đang xử lý</button>}
          </div>
          {!isOwner && pending(displayed) && <p>Người tạo đơn có thể tiếp tục thanh toán hoặc kích hoạt gói.</p>}
          {isOwner && displayed.state === "PENDING_PAYMENT" && <>
            {displayed.pay_url ? <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {displayed.qr_image &&
                // eslint-disable-next-line @next/next/no-img-element -- the PNG is generated per order by the backend
                <img className="h-52 w-52 rounded-lg bg-white" width={208} height={208} src={displayed.qr_image} alt="Mã QR thanh toán của đơn trên MoMo Test" />}
              <div className="space-y-3 text-sm">
                <p>{displayed.qr_image ? "Mở ứng dụng MoMo Test, quét mã và hoàn tất thông tin xác thực mà MoMo yêu cầu." :
                  "Mở trang MoMo Test để lấy mã QR và hoàn tất thanh toán."}</p>
                <p role="status">{pollError ? "Chưa đọc được trạng thái. Bạn có thể kiểm tra lại." : "Đang chờ MoMo Test gửi kết quả thanh toán."}</p>
                <div className="flex flex-wrap gap-2">
                  <a className={primary} href={displayed.pay_url} target="_blank" rel="noopener noreferrer">Mở MoMo Test <ArrowUpRight size={16} /></a>
                  <button className={secondary} disabled={busy} onClick={() => void run(async () => {
                    setDetail(await reconcilePayment(displayed.id));
                    await load();
                  }, "Chưa đối soát được với MoMo Test. Hãy thử lại sau.")}>Kiểm tra kết quả</button>
                </div>
              </div>
            </div> : <div className="flex flex-wrap gap-2">
              <button className={primary} disabled={busy || !data.sandbox} onClick={() => void start(displayed.id)}>Mở thanh toán QR</button>
              <button className={secondary} disabled={busy || !data.sandbox} onClick={() => void run(async () => {
                setDetail(await reconcilePayment(displayed.id));
                await load();
              }, "Chưa đối soát được với MoMo Test. Hãy thử lại sau.")}>Kiểm tra kết quả</button>
            </div>}
          </>}
          {isOwner && displayed.state === "PAID" && <>
            <p role="status">MidCV đã xác minh giao dịch. Chọn «Kích hoạt gói» để bắt đầu hoặc gia hạn quyền lợi Pro.</p>
            <button className={primary} disabled={busy} onClick={() => void run(async () => {
              setDetail(await confirmPlan(displayed.id));
              await load();
            }, "Chưa cập nhật được trạng thái gói. Hãy làm mới để kiểm tra.")}>Kích hoạt gói</button>
          </>}
          {displayed.state === "ACTIVATED" && <p role="status">Thời hạn của đơn {billingDate(displayed.starts_at)} – {billingDate(displayed.ends_at)}</p>}
          {displayed.state === "PAYMENT_FAILED" && <p>Gói hiện tại vẫn có hiệu lực theo thời hạn cũ. Bạn có thể tạo đơn mới.</p>}
        </article>}
        {!data.sandbox && (
          <p role="status" className="rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-3 text-sm">
            {sandboxStatus && sandboxStatus !== "READY"
              ? sandboxProblems[sandboxStatus]
              : "Chưa đọc được cấu hình thanh toán MoMo Test. Hãy làm mới trạng thái."}
            {" "}Bạn vẫn có thể xem gói đang dùng và lịch sử giao dịch.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {data.plans.map(plan => (
            <article key={plan.code} className="space-y-3 rounded-xl border border-[var(--border)] p-4">
              <h3 className="font-semibold text-[var(--heading)]">{plan.name}</h3>
              <p className="text-lg font-semibold">{plan.amountVnd ? formatVnd(plan.amountVnd) : "Miễn phí"}
                {plan.amountVnd > 0 && <span className="ml-1 text-sm font-normal">/ {plan.durationDays} ngày</span>}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-sm">{plan.benefits.map(benefit => <li key={benefit}>{benefit}</li>)}</ul>
              {plan.amountVnd > 0 && <>
                {data.sandbox && !open && !unlimited && <>
                  <p className="text-sm">MoMo Test · Giao dịch thử, không thu tiền thật.</p>
                  <button type="button" className={primary} disabled={busy} onClick={() => void run(async () => {
                    requestId.current ??= crypto.randomUUID();
                    const order = await createOrder(requestId.current, plan.code);
                    requestId.current = null;
                    setDetail(order);
                    const session = await openPayment(order.id);
                    setDetail(session);
                    await load();
                  }, "Chưa mở được thanh toán. Hãy làm mới hoặc tiếp tục đơn đang xử lý.")}>
                    <QrCode size={17} /> {data.current.effective_plan === "PRO" ? "Gia hạn bằng QR" : "Đăng ký bằng QR"}
                  </button>
                </>}
              </>}
            </article>
          ))}
        </div>
        <section>
          <h3 className="mb-2 font-semibold text-[var(--heading)]">Lịch sử giao dịch</h3>
          {!data.orders.length && <p className="text-sm">Chưa có giao dịch.</p>}
          <ul className="divide-y divide-[var(--border)]">
            {data.orders.map(order => <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div>
                <p className="font-medium">{orderLabel(order)} · {formatVnd(order.amount_vnd)}</p>
                <p>{billingDate(order.created_at)} · {order.id}</p>
              </div>
              {order.provider === "MOMO_SANDBOX" && order.user_id === data.userId && <button className={secondary} disabled={busy}
                onClick={() => void run(async () => { setDetail(await readOrder(order.id)); }, "Không tải được đơn này.")}>Xem đơn</button>}
            </li>)}
          </ul>
        </section>
      </>}
    </section>
  );
}
