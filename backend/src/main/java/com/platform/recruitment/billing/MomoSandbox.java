package com.platform.recruitment.billing;

import com.fasterxml.jackson.databind.JsonNode;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
class MomoSandbox {
    private static final String GATEWAY = "https://test-payment.momo.vn/v2/gateway/api";
    private static final String IPN = "/api/v1/billing/momo/ipn";
    private static final Set<Integer> FINAL_FAILURES = Set.of(1001, 1002, 1003, 1004, 1005, 1006, 1007, 1017, 1026);
    private final String partner;
    private final String access;
    private final String secret;
    private final String ipn;
    private final String frontend;
    enum Availability { READY, DISABLED, PROFILE_BLOCKED, MERCHANT_MISSING, IPN_ORIGIN_INVALID, FRONTEND_ORIGIN_INVALID }

    private final Availability availability;
    private final boolean supportedEnvironment;
    private final RestClient client;

    MomoSandbox(Environment environment,
                @Value("${MIDCV_BILLING_SANDBOX_ENABLED:false}") boolean enabled,
                @Value("${MIDCV_MOMO_SANDBOX_PARTNER_CODE:}") String partner,
                @Value("${MIDCV_MOMO_SANDBOX_ACCESS_KEY:}") String access,
                @Value("${MIDCV_MOMO_SANDBOX_SECRET_KEY:}") String secret,
                @Value("${MIDCV_MOMO_SANDBOX_IPN_ORIGIN:}") String callback,
                @Value("${FRONTEND_PUBLIC_URL:http://localhost:3000}") String frontend) {
        this.partner = partner.strip();
        this.access = access.strip();
        this.secret = secret.strip();
        this.ipn = callback.strip().replaceAll("/+$", "") + IPN;
        this.frontend = frontend.strip().replaceAll("/+$", "");
        this.supportedEnvironment = !environment.acceptsProfiles(Profiles.of("prod", "production"));
        this.availability = configurationStatus(enabled, callback.strip().replaceAll("/+$", ""));
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(8)).build());
        factory.setReadTimeout(Duration.ofSeconds(35));
        this.client = RestClient.builder().requestFactory(factory).build();
    }

    Availability availability() { return availability; }

    boolean available() { return availability == Availability.READY; }

    private Availability configurationStatus(boolean enabled, String callback) {
        if (!supportedEnvironment) return Availability.PROFILE_BLOCKED;
        if (!enabled) return Availability.DISABLED;
        if (partner.isBlank() || access.isBlank() || secret.isBlank()) return Availability.MERCHANT_MISSING;
        if (!isOrigin(callback, true) || !isPublicCallbackHost(URI.create(callback).getHost())) return Availability.IPN_ORIGIN_INVALID;
        if (!isOrigin(frontend, false)) return Availability.FRONTEND_ORIGIN_INVALID;
        return Availability.READY;
    }

    boolean supportedEnvironment() { return supportedEnvironment; }

    String partner() { return partner; }

    record Checkout(String payUrl, String qrPayload, int resultCode) {}
    record Result(String partner, String orderId, String requestId, long amount, long transId, int code) {
        boolean paid() { return code == 0 && transId > 0; }
        boolean failed() { return FINAL_FAILURES.contains(code); }
    }

    Checkout create(UUID id, int amount, boolean company) {
        String orderId = id.toString();
        String redirect = frontend + customerLink(id, company);
        var body = new LinkedHashMap<String, Object>();
        body.put("partnerCode", partner);
        body.put("requestId", orderId);
        body.put("amount", amount);
        body.put("orderId", orderId);
        body.put("orderInfo", company ? "MidCV Doanh nghiep Pro" : "MidCV Ung vien Pro");
        body.put("redirectUrl", redirect);
        body.put("ipnUrl", ipn);
        body.put("requestType", "captureWallet");
        body.put("extraData", "");
        body.put("autoCapture", true);
        body.put("lang", "vi");
        body.put("signature", sign("accessKey=" + access
                + "&amount=" + amount + "&extraData=&ipnUrl=" + ipn
                + "&orderId=" + orderId + "&orderInfo=" + body.get("orderInfo")
                + "&partnerCode=" + partner + "&redirectUrl=" + redirect
                + "&requestId=" + orderId + "&requestType=captureWallet"));
        JsonNode response = post("/create", body);
        verifyResponse(response, orderId, orderId);
        int code = integer(response, "resultCode");
        if (code == 98) return new Checkout(null, null, code);
        if (code != 0 || !response.path("amount").isIntegralNumber() || response.path("amount").asLong() != amount)
            throw unavailable();
        String payUrl = requiredText(response, "payUrl");
        URI uri;
        try { uri = URI.create(payUrl); }
        catch (IllegalArgumentException e) { throw unavailable(); }
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getUserInfo() != null || !"test-payment.momo.vn".equalsIgnoreCase(uri.getHost())
                || (uri.getPort() != -1 && uri.getPort() != 443))
            throw unavailable();
        String qr = response.path("qrCodeUrl").asText("");
        if (qr.length() > 2000 || payUrl.length() > 2000) throw unavailable();
        return new Checkout(payUrl, qr.isBlank() ? null : qr, code);
    }

    Result query(UUID id) {
        String orderId = id.toString();
        String requestId = UUID.randomUUID().toString();
        var response = post("/query", Map.of("partnerCode", partner, "orderId", orderId,
                "requestId", requestId, "lang", "vi", "signature", sign("accessKey=" + access
                        + "&orderId=" + orderId + "&partnerCode=" + partner + "&requestId=" + requestId)));
        verifyResponse(response, orderId, requestId);
        return result(response);
    }

    Result authenticatedIpn(JsonNode body) {
        if (!available() || body == null || !body.isObject()) throw invalidIpn();
        StringBuilder raw = new StringBuilder("accessKey=").append(access);
        for (String field : new String[]{"amount", "extraData", "message", "orderId", "orderInfo",
                "orderType", "partnerCode", "payType", "requestId", "responseTime", "resultCode", "transId"}) {
            JsonNode value = body.get(field);
            if (value == null || (!value.isTextual() && !value.isIntegralNumber())) throw invalidIpn();
            raw.append('&').append(field).append('=').append(value.asText());
        }
        String signature = body.path("signature").asText();
        if (!signature.matches("[a-fA-F0-9]{64}") || !MessageDigest.isEqual(
                HexFormat.of().parseHex(signature), HexFormat.of().parseHex(sign(raw.toString())))) throw invalidIpn();
        if (!body.path("resultCode").isIntegralNumber() || !body.path("resultCode").canConvertToInt()
                || !body.path("amount").isIntegralNumber() || !body.path("transId").isIntegralNumber())
            throw invalidIpn();
        return result(body);
    }

    static String customerLink(UUID id, boolean company) {
        return (company ? "/recruiter" : "/candidate") + "/account?tab=plan&order=" + id;
    }

    private Result result(JsonNode body) {
        return new Result(requiredText(body, "partnerCode"), requiredText(body, "orderId"),
                requiredText(body, "requestId"), body.path("amount").isIntegralNumber() ? body.path("amount").asLong(-1) : -1,
                body.path("transId").isIntegralNumber() ? body.path("transId").asLong(0) : 0, integer(body,"resultCode"));
    }

    private void verifyResponse(JsonNode data, String orderId, String requestId) {
        if (!partner.equals(data.path("partnerCode").asText()) || !orderId.equals(data.path("orderId").asText())
                || !requestId.equals(data.path("requestId").asText())) throw unavailable();
    }

    private JsonNode post(String path, Map<String, ?> body) {
        try {
            var result = client.post().uri(GATEWAY + path).contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(JsonNode.class);
            if (result == null || !result.isObject()) throw unavailable();
            return result;
        } catch (RestClientException e) {
            throw unavailable();
        }
    }

    private String sign(String raw) {
        return sign(secret, raw);
    }

    static String sign(String key, String raw) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Không thể ký yêu cầu thanh toán.", e);
        }
    }

    private static int integer(JsonNode data, String field) {
        if (!data.path(field).isIntegralNumber() || !data.path(field).canConvertToInt()) throw unavailable();
        return data.path(field).asInt();
    }

    private static String requiredText(JsonNode data, String field) {
        String value = data.path(field).asText("");
        if (value.isBlank()) throw unavailable();
        return value;
    }

    private static boolean isPublicCallbackHost(String host) {
        String normalized = host.toLowerCase(java.util.Locale.ROOT).replaceFirst("[.]$", "");
        return normalized.contains(".") && !normalized.matches("[0-9.]+")
                && !normalized.endsWith(".localhost") && !normalized.endsWith(".local")
                && !normalized.endsWith(".internal");
    }

    private static boolean isOrigin(String value, boolean httpsOnly) {
        try {
            var uri = URI.create(value);
            return uri.getHost() != null && uri.getRawUserInfo() == null && uri.getRawQuery() == null
                    && uri.getRawFragment() == null && uri.getRawPath().isEmpty()
                    && ("https".equals(uri.getScheme()) || !httpsOnly && "http".equals(uri.getScheme()));
        } catch (IllegalArgumentException e) { return false; }
    }

    private static CustomException unavailable() {
        return new CustomException(ErrorCode.INTERNAL_SERVER_ERROR, "Chưa nhận được phản hồi hợp lệ từ MoMo Test. Vui lòng thử lại với đơn hiện tại.");
    }

    private static CustomException invalidIpn() {
        return new CustomException(ErrorCode.VALIDATION_ERROR, "Thông báo thanh toán không hợp lệ.");
    }
}
