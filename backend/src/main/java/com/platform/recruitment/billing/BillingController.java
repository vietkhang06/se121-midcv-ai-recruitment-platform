package com.platform.recruitment.billing;

import com.fasterxml.jackson.databind.JsonNode;
import com.platform.recruitment.common.ApiResponse;
import com.platform.recruitment.user.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class BillingController {
    private final BillingService billing;
    private final MomoSandbox momo;
    private final BillingCompanyPermissions permissions;

    public BillingController(BillingService billing, MomoSandbox momo, BillingCompanyPermissions permissions) {
        this.billing = billing;
        this.momo = momo;
        this.permissions = permissions;
    }

    public record Checkout(@NotNull UUID requestId, @NotNull String planCode) {}
    public record BillingManagerChange(@NotNull Boolean granted, @NotBlank @Size(max = 500) String reason) {}

    @PutMapping("/admin/billing/companies/{companyId}/managers/{userId}")
    public ApiResponse<?> changeBillingManager(@AuthenticationPrincipal User admin, @PathVariable UUID companyId,
                                               @PathVariable UUID userId, @Valid @RequestBody BillingManagerChange request) {
        return ApiResponse.success(permissions.change(admin, companyId, userId, request.granted(), request.reason()));
    }

    @GetMapping("/billing")
    public ApiResponse<?> dashboard(@AuthenticationPrincipal User user) {
        return ApiResponse.success(billing.dashboard(user));
    }

    @PostMapping("/billing/orders")
    public ApiResponse<?> checkout(@AuthenticationPrincipal User user, @Valid @RequestBody Checkout request) {
        return ApiResponse.success(billing.checkout(user, request.requestId(), request.planCode()));
    }

    @GetMapping("/billing/orders/{id}")
    public ApiResponse<?> detail(@AuthenticationPrincipal User user, @PathVariable UUID id,
                                 @RequestParam(defaultValue = "true") boolean includeQr) {
        return ApiResponse.success(billing.detail(user, id, includeQr));
    }

    @PostMapping("/billing/orders/{id}/payment-session")
    public ApiResponse<?> startPayment(@AuthenticationPrincipal User user, @PathVariable UUID id) {
        return ApiResponse.success(billing.startPayment(user, id));
    }

    @PostMapping("/billing/orders/{id}/reconcile")
    public ApiResponse<?> reconcile(@AuthenticationPrincipal User user, @PathVariable UUID id) {
        return ApiResponse.success(billing.reconcile(user, id));
    }

    @PostMapping("/billing/orders/{id}/confirm")
    public ApiResponse<?> confirm(@AuthenticationPrincipal User user, @PathVariable UUID id) {
        return ApiResponse.success(billing.confirm(user, id));
    }

    @PostMapping("/billing/momo/ipn")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void notifyPayment(@RequestBody JsonNode notification) {
        billing.recordIpn(momo.authenticatedIpn(notification));
    }

    @GetMapping("/admin/billing")
    public ApiResponse<?> adminDashboard(@AuthenticationPrincipal User admin,
                                         @RequestParam(defaultValue = "0") int page,
                                         @RequestParam(required = false) UUID order) {
        return ApiResponse.success(billing.adminDashboard(admin, page, order));
    }
}
