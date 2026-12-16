package com.platform.recruitment.billing;

import com.platform.recruitment.admin.service.AdminAuditLogService;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyService;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class BillingCompanyAuthorizationTest {

    @Test
    void concurrentCheckoutRequestsFromMultipleHrUsersCannotCreateOrdersOrContactMomo() throws Exception {
        JdbcTemplate database = mock(JdbcTemplate.class);
        CompanyService companies = mock(CompanyService.class);
        MomoSandbox momo = mock(MomoSandbox.class);
        var permissions = new BillingCompanyPermissions(database, mock(AdminAuditLogService.class));
        BillingService billing = new BillingService(database, companies, momo, mock(PlatformTransactionManager.class), permissions);
        Company company = Company.builder().name("Doanh nghiệp kiểm thử").build();
        company.setId(UUID.randomUUID());
        User first = recruiter();
        User second = recruiter();
        UUID requestId = UUID.randomUUID();

        when(momo.available()).thenReturn(true);
        for (User member : List.of(first, second)) {
            when(companies.getCompanyEntity(member)).thenReturn(company);
            when(database.queryForList(contains("JOIN recruiter_profiles"), eq(company.getId()), eq(member.getId())))
                    .thenReturn(List.of(Map.of("id", company.getId())));
            when(database.queryForList(contains("billing_plan_orders"), eq(requestId), eq(member.getId()), eq(company.getId())))
                    .thenReturn(List.of());
            when(database.queryForObject(contains("billing_assignment_required"), eq(Boolean.class),
                    eq(company.getId()), eq(member.getId()))).thenReturn(false);
        }

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Callable<ErrorCode>> purchases = List.of(
                    () -> deniedCheckout(billing, first, requestId),
                    () -> deniedCheckout(billing, second, requestId));
            for (var result : executor.invokeAll(purchases, 5, TimeUnit.SECONDS)) {
                assertEquals(ErrorCode.ACCESS_DENIED, result.get());
            }
        }
        for (User member : List.of(first, second)) {
            verify(database).queryForList(contains("JOIN recruiter_profiles"), eq(company.getId()), eq(member.getId()));
            verify(database).queryForList(contains("billing_plan_orders"), eq(requestId), eq(member.getId()), eq(company.getId()));
            verify(database).queryForObject(contains("billing_assignment_required"), eq(Boolean.class),
                    eq(company.getId()), eq(member.getId()));
        }
        verify(database, times(2)).queryForList(contains("pg_advisory_xact_lock"), eq("company-billing:" + company.getId()));
        verify(momo, times(2)).available();
        verifyNoMoreInteractions(database, momo);
    }

    private static ErrorCode deniedCheckout(BillingService billing, User user, UUID requestId) {
        return assertThrows(CustomException.class, () -> billing.checkout(user, requestId, "RECRUITER_PRO")).getErrorCode();
    }

    private static User recruiter() {
        User user = User.builder().role(Role.HR).build();
        user.setId(UUID.randomUUID());
        return user;
    }
}
