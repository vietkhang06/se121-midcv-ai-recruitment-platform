package com.platform.recruitment.billing;

import com.platform.recruitment.admin.service.AdminAuditLogService;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class BillingCompanyPermissions {
    private final JdbcTemplate db;
    private final AdminAuditLogService audit;

    void lockCompany(UUID companyId) {
        db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(CAST(? AS text), 0))",
                "company-billing:" + companyId);
    }

    public boolean mayPurchase(UUID companyId, UUID userId) {
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM companies c JOIN recruiter_profiles r ON r.company_id=c.id
                JOIN users u ON u.id=r.user_id
                WHERE c.id=? AND u.id=? AND u.role='HR' AND u.account_status='ACTIVE' AND u.is_active IS TRUE
                  AND (r.billing_manager OR (NOT c.billing_assignment_required AND
                       (SELECT count(*) FROM recruiter_profiles members WHERE members.company_id=c.id)=1))
            )
            """, Boolean.class, companyId, userId));
    }

    void requirePurchase(UUID companyId, UUID userId) {
        if (!mayPurchase(companyId, userId)) {
            throw new CustomException(ErrorCode.ACCESS_DENIED,
                    "Bạn chưa được cấp quyền thanh toán cho doanh nghiệp này. Hãy liên hệ quản trị viên.");
        }
    }

    @Transactional
    public Map<String, Object> change(User admin, UUID companyId, UUID userId, boolean granted, String reason) {
        if (admin == null || admin.getRole() != Role.ADMIN || admin.isSuspended() || admin.isDeactivated()) {
            throw new CustomException(ErrorCode.ACCESS_DENIED, "Chỉ quản trị viên có quyền gán quyền thanh toán.");
        }
        if (reason == null || reason.isBlank() || reason.length() > 500) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR, "Lý do thay đổi quyền phải có từ 1 đến 500 ký tự.");
        }
        lockCompany(companyId);
        var members = db.queryForList("""
            SELECT r.id, r.billing_manager, c.billing_assignment_required,
                   (u.role='HR' AND u.account_status='ACTIVE' AND u.is_active IS TRUE) AS eligible
            FROM recruiter_profiles r JOIN users u ON u.id=r.user_id JOIN companies c ON c.id=r.company_id
            WHERE c.id=? AND u.id=?
            FOR UPDATE OF r, u
            """, companyId, userId);
        if (members.isEmpty()) {
            throw new CustomException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thành viên của doanh nghiệp.");
        }
        var member = members.getFirst();
        if (granted && !Boolean.TRUE.equals(member.get("eligible"))) {
            throw new CustomException(ErrorCode.VALIDATION_ERROR, "Chỉ HR đang hoạt động mới có thể được cấp quyền.");
        }
        boolean explicitPolicy = Boolean.TRUE.equals(member.get("billing_assignment_required"));
        boolean previouslyGranted = Boolean.TRUE.equals(member.get("billing_manager"));
        if (!explicitPolicy || previouslyGranted != granted) {
            db.update("UPDATE companies SET billing_assignment_required=true WHERE id=? AND NOT billing_assignment_required", companyId);
            db.update("UPDATE recruiter_profiles SET billing_manager=? WHERE id=?", granted, member.get("id"));
            audit.log(admin, granted ? "BILLING_MANAGER_GRANTED" : "BILLING_MANAGER_REVOKED",
                    "COMPANY", companyId,
                    "userId=" + userId + ",explicit=" + explicitPolicy + ",granted=" + previouslyGranted,
                    "userId=" + userId + ",explicit=true,granted=" + granted, reason.strip(), null, null);
        }
        return Map.of("companyId", companyId, "userId", userId, "granted", granted);
    }
}
