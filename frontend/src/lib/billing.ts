import { productRequest } from "./productApi";

export type BillingOrder = {
  id: string;
  user_id: string;
  company_id: string | null;
  email?: string;
  company_name?: string | null;
  plan_code: string;
  amount_vnd: number;
  duration_days: number;
  state: "PENDING_PAYMENT" | "PAYMENT_FAILED" | "PAID" | "ACTIVATED" | "REJECTED";
  provider: "MOMO_SANDBOX" | "LEGACY_INTERNAL";
  provider_transaction_id?: string | null;
  provider_result_code?: number | null;
  created_at: string;
  paid_at?: string | null;
  activated_at?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  pay_url?: string | null;
  qr_image?: string | null;
};

export function orderLabel(order: BillingOrder) {
  if (order.provider === "LEGACY_INTERNAL" && order.state !== "ACTIVATED") return "Mô phỏng cũ";
  switch (order.state) {
    case "PENDING_PAYMENT": return "Chờ thanh toán";
    case "PAID": return "Đã xác minh · Chờ bạn kích hoạt";
    case "PAYMENT_FAILED": return order.provider_result_code === 1005 ? "QR đã hết hạn" : "Thanh toán chưa thành công";
    case "ACTIVATED": return "Đã kích hoạt";
    case "REJECTED": return "Đã đóng";
  }
}

export function planLabel(code: string) {
  return code === "RECRUITER_PRO" ? "Doanh nghiệp Pro" : "Ứng viên Pro";
}

export const formatVnd = (amount: number) => new Intl.NumberFormat("vi-VN", {
  style: "currency", currency: "VND",
}).format(amount);

export const billingDate = (value?: string | null) =>
  value ? new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "—";

export const sandboxProblems = {
  DISABLED: "Môi trường này chưa bật thanh toán MoMo Test.",
  PROFILE_BLOCKED: "Thanh toán MoMo Test chỉ mở ở môi trường kiểm thử.",
  MERCHANT_MISSING: "Chưa cấu hình đủ thông tin tài khoản MoMo Test.",
  IPN_ORIGIN_INVALID: "Địa chỉ HTTPS nhận kết quả MoMo Test đang thiếu hoặc sai định dạng.",
  FRONTEND_ORIGIN_INVALID: "Địa chỉ quay về MidCV sau thanh toán đang thiếu hoặc sai định dạng.",
} as const;

export type BillingPlan = { code: string; name: string; amountVnd: number; durationDays: number; benefits: string[] };

export type BillingDashboard = {
  sandbox: boolean;
  sandboxStatus?: "READY" | keyof typeof sandboxProblems;
  userId: string;
  current: { effective_plan: string; expires_at: string | null };
  plans: BillingPlan[];
  purchaseEligibility?: { allowed: boolean; verificationStatus?: string; operationalStatus?: string; requiresBillingAssignment?: boolean };
  orders: BillingOrder[];
};

export type AdminBilling = {
  orders: BillingOrder[];
  selected?: BillingOrder;
  hasMore: boolean;
  legacy: { id: string; email: string; role: string; created_at: string }[];
};

export const readBilling = () => productRequest<BillingDashboard>("/billing");
export const createOrder = (requestId: string, planCode: string) =>
  productRequest<BillingOrder>("/billing/orders", { requestId, planCode });
export const readOrder = (id: string, includeQr = true) =>
  productRequest<BillingOrder>(`/billing/orders/${id}?includeQr=${includeQr}`);
export const openPayment = (id: string) => productRequest<BillingOrder>(`/billing/orders/${id}/payment-session`, {});
export const reconcilePayment = (id: string) => productRequest<BillingOrder>(`/billing/orders/${id}/reconcile`, {});
export const confirmPlan = (id: string) => productRequest<BillingOrder>(`/billing/orders/${id}/confirm`, {});
export const readAdminBilling = (page: number, order: string | null) => productRequest<AdminBilling>(
  `/admin/billing?${new URLSearchParams({page: String(page), ...(order ? {order} : {})})}`,
);
