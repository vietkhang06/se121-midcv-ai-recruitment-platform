package com.platform.recruitment.billing;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyService;
import com.platform.recruitment.user.AccountPlan;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.imageio.ImageIO;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.qrcode.QRCodeWriter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class BillingService {
    private static final int PAGE_SIZE = 25;
    private static final String CANDIDATE_ONLY = "user_id=? AND company_id IS NULL";
    private static final String COMPANY_ONLY = "company_id=?";
    private final JdbcTemplate db;
    private final CompanyService companies;
    private final MomoSandbox momo;
    private final TransactionTemplate reconciliation;
    private final BillingCompanyPermissions companyPermissions;

    public BillingService(JdbcTemplate db, CompanyService companies, MomoSandbox momo,
                          PlatformTransactionManager transactions, BillingCompanyPermissions companyPermissions) {
        this.db = db;
        this.companies = companies;
        this.momo = momo;
        this.reconciliation = new TransactionTemplate(transactions);
        this.companyPermissions = companyPermissions;
    }

    public record Plan(String code, String name, int amountVnd, int durationDays, List<String> benefits) {}
    private static final Plan CANDIDATE_STANDARD = new Plan("CANDIDATE_STANDARD", "Ứng viên Standard", 0, 0,
            List.of("Tối đa " + AccountPlan.STANDARD.getMaxCvLimit() + " CV trong thư viện", "Tìm việc và nộp đơn bằng CV đã xác nhận"));
    private static final Plan CANDIDATE_PRO = new Plan("CANDIDATE_PRO", "Ứng viên Pro", 49_000, 30,
            List.of("Tối đa " + AccountPlan.PRO.getMaxCvLimit() + " CV trong thư viện", "Bao gồm các chức năng của Standard"));
    private static final Plan RECRUITER_STANDARD = new Plan("RECRUITER_STANDARD", "Doanh nghiệp Standard", 0, 0,
            List.of("Đăng tin và quản lý đơn theo điều kiện xác minh", "Quyền xem CV theo hạn mức doanh nghiệp"));
    private static final Plan RECRUITER_PRO = new Plan("RECRUITER_PRO", "Doanh nghiệp Pro", 199_000, 30,
            List.of("Xem chi tiết đối sánh cho đơn đủ điều kiện", "Dịch vụ AI cho từng tin được kích hoạt riêng bằng credit"));
    private record Scope(UUID id, String where) {}

    @Transactional(readOnly = true)
    public Map<String, Object> dashboard(User user) {
        Company company = company(user);
        boolean candidate = company == null;
        Scope scope = scope(user, company);
        var current = candidate
                ? db.queryForMap("""
                    SELECT CASE WHEN candidate_pro_until <= now() THEN 'STANDARD' ELSE account_plan END AS effective_plan,
                           candidate_pro_until AS expires_at
                    FROM users WHERE id=?
                    """, scope.id())
                : db.queryForMap("""
                    SELECT CASE WHEN recruiter_plan='PRO' AND recruiter_pro_until > now() THEN 'PRO' ELSE 'STANDARD' END AS effective_plan,
                           recruiter_pro_until AS expires_at
                    FROM companies WHERE id=?
                    """, scope.id());
        boolean canManageBilling = candidate || companyPermissions.mayPurchase(company.getId(), user.getId());
        var eligibility = candidate ? Map.of("allowed", true)
                : Map.of("allowed", company.isOperational() && "VERIFIED".equals(company.getVerificationStatus().name()) && canManageBilling,
                         "requiresBillingAssignment", !canManageBilling,
                         "verificationStatus", company.getVerificationStatus().name(),
                         "operationalStatus", company.getOperationalStatus().name());
        return Map.of("sandbox", momo.available(), "sandboxStatus", momo.availability().name(), "userId", user.getId(), "current", current,
                "purchaseEligibility", eligibility,
                "plans", candidate ? List.of(CANDIDATE_STANDARD, CANDIDATE_PRO) : List.of(RECRUITER_STANDARD, RECRUITER_PRO),
                "orders", db.queryForList("SELECT * FROM billing_plan_orders WHERE " + scope.where()
                        + " ORDER BY (provider='MOMO_SANDBOX' AND state IN ('PENDING_PAYMENT','PAID')) DESC,"
                        + " created_at DESC, id DESC LIMIT 25", scope.id()).stream().map(BillingService::safeOrder).toList());
    }

    @Transactional
    public Map<String, Object> checkout(User user, UUID id, String code) {
        requireSandbox();
        Company company = company(user);
        Scope scope = scope(user, company);
        Plan plan = company == null ? CANDIDATE_PRO : RECRUITER_PRO;
        if (!plan.code().equals(code)) throw invalid("Gói không phù hợp với tài khoản.");
        if (company == null) {
            var row = db.queryForMap("SELECT account_plan,candidate_pro_until FROM users WHERE id=?", user.getId());
            if ("PRO".equals(row.get("account_plan")) && row.get("candidate_pro_until") == null)
                throw invalid("Tài khoản đã có PRO không giới hạn thời gian.");
        } else {
            companyPermissions.lockCompany(company.getId());
            checkEligibleCompany(company.getId(), user.getId(), false);
        }
        var prior = db.queryForList("SELECT * FROM billing_plan_orders WHERE id=? AND user_id=? AND " + scope.where(),
                id, user.getId(), scope.id());
        if (!prior.isEmpty()) {
            requireMomoOrder(prior.getFirst());
            return safeOrder(prior.getFirst());
        }

        if (company != null) companyPermissions.requirePurchase(company.getId(), user.getId());

        int inserted = db.update("""
            INSERT INTO billing_plan_orders(id,user_id,company_id,plan_code,amount_vnd,duration_days,state,provider,provider_partner_code)
            VALUES (?,?,?,?,?,?,'PENDING_PAYMENT','MOMO_SANDBOX',?) ON CONFLICT DO NOTHING
            """, id, user.getId(), company == null ? null : company.getId(), plan.code(), plan.amountVnd(),
                plan.durationDays(), momo.partner());
        if (inserted == 0) {
            var orders = db.queryForList("SELECT * FROM billing_plan_orders WHERE id=? AND user_id=? AND " + scope.where(),
                    id, user.getId(), scope.id());
            if (!orders.isEmpty()) {
                requireMomoOrder(orders.getFirst());
                return safeOrder(orders.getFirst());
            }
            throw conflict("Đã có đơn đang xử lý. Vui lòng mở lại đơn đó.");
        }
        return safeOrder(order(id, false));
    }

    public Map<String, Object> detail(User user, UUID id, boolean includeQr) {
        var row = ownOrder(user, id, false);
        var view = safeOrder(row);
        if ("PENDING_PAYMENT".equals(state(row)) && momo.available() && momo.partner().equals(row.get("provider_partner_code"))) {
            view.put("pay_url", row.get("pay_url"));
            if (includeQr && row.get("qr_payload") instanceof String payload) view.put("qr_image", qrImage(payload));
        }
        return view;
    }

    // Reserve the order in checkout() before making the external HTTP request.
    // Using the same order/request ID lets MoMo deduplicate retries after a timeout.
    @Transactional
    public Map<String, Object> startPayment(User user, UUID id) {
        requireSandbox();
        Company company = company(user);
        if (company != null) companyPermissions.lockCompany(company.getId());
        var row = ownOrder(user, id, false);
        requirePartner(row);
        if (row.get("company_id") instanceof UUID companyId) checkEligibleCompany(companyId, user.getId(), false);
        if ("PENDING_PAYMENT".equals(state(row)) && row.get("pay_url") == null) {
            if (company != null) companyPermissions.requirePurchase(company.getId(), user.getId());
            var session = momo.create(id, ((Number) row.get("amount_vnd")).intValue(), row.get("company_id") != null);
            if (session.resultCode() == 98) {
                db.update("""
                    UPDATE billing_plan_orders SET state='PAYMENT_FAILED',provider_result_code=98
                    WHERE id=? AND state='PENDING_PAYMENT' AND pay_url IS NULL
                    """, id);
            } else {
                db.update("""
                    UPDATE billing_plan_orders SET pay_url=?,qr_payload=? WHERE id=? AND state='PENDING_PAYMENT'
                    """, session.payUrl(), session.qrPayload(), id);
            }
        }
        return detail(user, id, true);
    }

    public Map<String, Object> reconcile(User user, UUID id) {
        requireSandbox();
        var row = ownOrder(user, id, false);
        requirePartner(row);
        int claimed = db.update("""
            UPDATE billing_plan_orders SET last_checked_at=now() WHERE id=? AND state='PENDING_PAYMENT'
            AND (last_checked_at IS NULL OR last_checked_at < now() - interval '15 seconds')
            """, id);
        if (claimed == 1) {
            var result = momo.query(id);
            reconciliation.executeWithoutResult(status -> recordPayment(result, false));
        }
        return detail(user, id, true);
    }

    @Transactional
    public void recordIpn(MomoSandbox.Result result) {
        recordPayment(result, true);
    }

    private void recordPayment(MomoSandbox.Result result, boolean ipn) {
        UUID id;
        try { id = UUID.fromString(result.orderId()); }
        catch (IllegalArgumentException e) { throw missing(); }
        var row = order(id, true);
        requireMomoOrder(row);
        if (!result.partner().equals(row.get("provider_partner_code")) || (ipn && !id.toString().equals(result.requestId())))
            throw invalid("Thông báo không khớp đơn thanh toán.");
        // Query may report nonfinal service errors without an amount. They leave the order pending.
        if (!result.paid() && !result.failed()) {
            if (result.code() == 0) throw invalid("Thiếu mã giao dịch MoMo.");
            return;
        }
        if (result.amount() != ((Number) row.get("amount_vnd")).longValue())
            throw invalid("Số tiền không khớp đơn thanh toán.");
        if ("ACTIVATED".equals(state(row)) || "PAID".equals(state(row))) {
            if (result.paid() && !Objects.equals(result.transId(), row.get("provider_transaction_id")))
                throw conflict("Đơn đã gắn với giao dịch khác.");
            return;
        }
        if ("PAYMENT_FAILED".equals(state(row)) && result.failed()) return;
        if (!"PENDING_PAYMENT".equals(state(row)))
            throw conflict("Cổng thanh toán báo kết quả khác với trạng thái cuối của đơn.");
        if (result.paid()) {
            db.update("""
                UPDATE billing_plan_orders SET state='PAID', paid_at=now(),
                       provider_transaction_id=?, provider_result_code=0, qr_payload=NULL, pay_url=NULL WHERE id=?
                """, result.transId(), id);
            notifyResult(row, "BILLING_PAID", "Đã xác minh thanh toán sandbox",
                    "MoMo Test đã xác nhận giao dịch thử " + money(row) + " cho đơn " + id + ". Đăng nhập và chọn Kích hoạt gói để cập nhật quyền lợi.");
        } else {
            db.update("""
                UPDATE billing_plan_orders SET state='PAYMENT_FAILED',provider_result_code=?,
                       qr_payload=NULL,pay_url=NULL WHERE id=?
                """, result.code(), id);
            notifyResult(row, "BILLING_FAILED", "Thanh toán sandbox chưa hoàn tất",
                    (result.code() == 1005 ? "Mã QR đã hết hạn." : "MoMo Test xác nhận thanh toán không thành công.")
                            + " Mã đơn " + id + ".");
        }
    }

    @Transactional
    public Map<String, Object> confirm(User user, UUID id) {
        if (!momo.supportedEnvironment()) throw denied("Không thể kích hoạt giao dịch thử trên môi trường này.");
        var row = ownOrder(user, id, true);
        if ("ACTIVATED".equals(state(row))) return safeOrder(row);
        if (!"PAID".equals(state(row)) || row.get("provider_transaction_id") == null)
            throw conflict("MidCV chưa xác minh thanh toán cho đơn này.");
        activate(row, id);
        db.update("UPDATE billing_plan_orders SET state='ACTIVATED',activated_at=now() WHERE id=?", id);
        var active = order(id, false);
        notifyResult(row, "BILLING_ACTIVATED", "Đã kích hoạt gói Pro",
                "Đơn " + id + " đã được kích hoạt. Mở mục Gói tài khoản để xem thời hạn mới.");
        return safeOrder(active);
    }

    private Map<String, Object> ownOrder(User user, UUID id, boolean lock) {
        Company company = company(user);
        var rows = db.queryForList("""
            SELECT * FROM billing_plan_orders WHERE id=? AND user_id=? AND company_id IS NOT DISTINCT FROM ?
            """ + (lock ? " FOR UPDATE" : ""), id, user.getId(), company == null ? null : company.getId());
        if (rows.isEmpty()) throw missing();
        requireMomoOrder(rows.getFirst());
        return rows.getFirst();
    }

    private void notifyResult(Map<String, Object> row, String kind, String title, String message) {
        UUID id = (UUID) row.get("id");
        UUID user = (UUID) row.get("user_id");
        UUID notice = UUID.randomUUID();
        db.update("INSERT INTO inbox_notifications(id,user_id,kind,title,body,href) VALUES (?,?,?,?,?,?)",
                notice, user, kind, title, message, MomoSandbox.customerLink(id, row.get("company_id") != null));
        db.update("INSERT INTO inbox_email_outbox(id,notification_id) VALUES (?,?)", UUID.randomUUID(), notice);
        db.update("""
            INSERT INTO inbox_notifications(id,user_id,kind,title,body,href)
            SELECT gen_random_uuid(),id,?,?,?,? FROM users WHERE role='ADMIN' AND account_status='ACTIVE'
            """, kind, title, "Đơn " + id + " · " + row.get("plan_code") + " · " + money(row), "/admin/billing?order=" + id);
    }

    private static String money(Map<String, Object> row) {
        return String.format(java.util.Locale.forLanguageTag("vi-VN"), "%,d VND", ((Number) row.get("amount_vnd")).intValue());
    }

    private static Map<String, Object> safeOrder(Map<String, Object> row) {
        var result = new LinkedHashMap<>(row);
        result.remove("qr_payload");
        result.remove("pay_url");
        result.remove("provider_partner_code");
        result.remove("last_checked_at");
        if (result.get("provider_transaction_id") instanceof Number transaction)
            result.put("provider_transaction_id", transaction.toString());
        return result;
    }

    private static String qrImage(String payload) {
        try (var png = new ByteArrayOutputStream()) {
            var qr = new QRCodeWriter().encode(payload, BarcodeFormat.QR_CODE, 300, 300,
                    Map.of(com.google.zxing.EncodeHintType.CHARACTER_SET, "UTF-8"));
            var image = new BufferedImage(qr.getWidth(), qr.getHeight(), BufferedImage.TYPE_BYTE_BINARY);
            for (int y = 0; y < qr.getHeight(); y++) {
                for (int x = 0; x < qr.getWidth(); x++) image.setRGB(x, y, qr.get(x, y) ? 0xff000000 : 0xffffffff);
            }
            if (ImageIO.write(image, "png", png)) {
                return "data:image/png;base64," + Base64.getEncoder().encodeToString(png.toByteArray());
            }
        } catch (IOException | com.google.zxing.WriterException e) {
            // The MoMo-hosted checkout link remains usable when the inline QR cannot be rendered.
        }
        return null;
    }

    private void requirePartner(Map<String, Object> row) {
        if (!momo.partner().equals(row.get("provider_partner_code")))
            throw conflict("Cấu hình MoMo Test hiện tại không khớp với đơn.");
    }

    private static void requireMomoOrder(Map<String, Object> row) {
        if (!"MOMO_SANDBOX".equals(row.get("provider"))) throw missing();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> adminDashboard(User admin, int page, UUID selected) {
        requireAdmin(admin);
        if (page < 0 || page > 10000) throw invalid("Trang không hợp lệ.");
        var orders = db.queryForList("""
            SELECT b.*, u.email, c.name AS company_name
            FROM billing_plan_orders b JOIN users u ON u.id=b.user_id
            LEFT JOIN companies c ON c.id=b.company_id
            ORDER BY (b.state='PAID') DESC, b.created_at DESC, b.id DESC LIMIT ? OFFSET ?
            """, PAGE_SIZE + 1, page * PAGE_SIZE);
        var legacy = db.queryForList("""
            SELECT r.id, r.created_at, r.reviewed_at, r.review_note, u.email, u.role
            FROM account_upgrade_requests r JOIN users u ON u.id=r.user_id
            WHERE r.reviewed_at IS NULL ORDER BY r.created_at, r.id LIMIT 25
            """);
        var result = new LinkedHashMap<String, Object>();
        result.put("orders", orders.stream().limit(PAGE_SIZE).map(BillingService::safeOrder).toList());
        result.put("hasMore", orders.size() > PAGE_SIZE);
        result.put("legacy", legacy);
        if (selected != null) {
            var rows = db.queryForList("""
                SELECT b.*,u.email,c.name AS company_name FROM billing_plan_orders b JOIN users u ON u.id=b.user_id
                LEFT JOIN companies c ON c.id=b.company_id WHERE b.id=?
                """, selected);
            if (!rows.isEmpty()) result.put("selected", safeOrder(rows.getFirst()));
        }
        return result;
    }

    private void activate(Map<String, Object> order, UUID id) {
        UUID user = (UUID) order.get("user_id");
        UUID company = (UUID) order.get("company_id");
        var actor = db.queryForMap("SELECT role,account_status FROM users WHERE id=? FOR UPDATE", user);
        if (!"ACTIVE".equals(actor.get("account_status"))
                || !(company == null ? "CANDIDATE" : "HR").equals(actor.get("role")))
            throw conflict("Tài khoản tạo đơn đã thay đổi hoặc không còn hoạt động.");
        int duration = ((Number) order.get("duration_days")).intValue();
        int updated;
        if (company == null) {
            updated = db.update("""
                WITH grant_period AS (
                    UPDATE users SET account_plan='PRO',
                        candidate_pro_until=greatest(coalesce(candidate_pro_until,now()),now()) + (? * interval '24 hours')
                    WHERE id=? AND (account_plan<>'PRO' OR candidate_pro_until IS NOT NULL)
                    RETURNING candidate_pro_until AS expires
                )
                UPDATE billing_plan_orders SET starts_at=expires-(? * interval '24 hours'), ends_at=expires
                FROM grant_period WHERE id=?
                """, duration, user, duration, id);
        } else {
            checkEligibleCompany(company, user, true);
            updated = db.update("""
                WITH grant_period AS (
                    UPDATE companies SET recruiter_plan='PRO', version=version+1,
                        recruiter_pro_until=greatest(coalesce(recruiter_pro_until,now()),now()) + (? * interval '24 hours')
                    WHERE id=? RETURNING recruiter_pro_until AS expires
                )
                UPDATE billing_plan_orders SET starts_at=expires-(? * interval '24 hours'), ends_at=expires
                FROM grant_period WHERE id=?
                """, duration, company, duration, id);
        }
        if (updated != 1) throw conflict("Không thể cập nhật thời hạn gói.");
    }

    private void checkEligibleCompany(UUID id, UUID user, boolean lock) {
        var allowed = db.queryForList("""
            SELECT c.id FROM companies c JOIN recruiter_profiles r ON r.company_id=c.id
            WHERE c.id=? AND r.user_id=? AND c.operational_status='ACTIVE' AND c.verification_status='VERIFIED'
            """ + (lock ? " FOR UPDATE OF c, r" : ""), id, user);
        if (allowed.isEmpty()) throw denied("Doanh nghiệp cần được xác minh và đang hoạt động.");
    }

    private Company company(User user) {
        if (user == null || user.isSuspended() || user.isDeactivated()) throw denied("Tài khoản không có quyền sử dụng gói.");
        if (user.getRole() == Role.CANDIDATE) return null;
        if (user.getRole() == Role.HR) return companies.getCompanyEntity(user);
        throw denied("Tài khoản không có quyền sử dụng gói.");
    }

    private static Scope scope(User user, Company company) {
        return company == null ? new Scope(user.getId(), CANDIDATE_ONLY) : new Scope(company.getId(), COMPANY_ONLY);
    }

    private Map<String, Object> order(UUID id, boolean lock) {
        var rows = db.queryForList("SELECT * FROM billing_plan_orders WHERE id=?" + (lock ? " FOR UPDATE" : ""), id);
        if (rows.isEmpty()) throw missing();
        return rows.getFirst();
    }

    private static String state(Map<String, Object> order) {
        return (String) order.get("state");
    }

    private void requireSandbox() {
        if (!momo.available()) throw denied("MoMo Test đang tắt hoặc chưa được cấu hình đầy đủ.");
    }

    private static void requireAdmin(User admin) {
        if (admin == null || admin.getRole() != Role.ADMIN || admin.isSuspended() || admin.isDeactivated())
            throw denied("Chỉ quản trị viên có quyền xem giao dịch.");
    }

    private static CustomException missing() { return new CustomException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy đơn."); }
    private static CustomException denied(String text) { return new CustomException(ErrorCode.ACCESS_DENIED, text); }
    private static CustomException invalid(String text) { return new CustomException(ErrorCode.VALIDATION_ERROR, text); }
    private static CustomException conflict(String text) { return new CustomException(ErrorCode.INVALID_STATE_TRANSITION, text); }
}
