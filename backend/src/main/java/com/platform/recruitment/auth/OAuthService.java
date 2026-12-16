package com.platform.recruitment.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import com.platform.recruitment.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriUtils;

import java.math.BigInteger;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.time.Instant;
import java.util.*;

@Service
@RequiredArgsConstructor
public class OAuthService {
    private final OAuthAccountRepository accounts;
    private final OAuthLoginStateRepository states;
    private final OAuthLoginTicketRepository tickets;
    private final OAuthPendingRegistrationRepository pendingRegistrations;
    private final UserRepository users;
    private final CandidateProfileRepository profiles;
    private final AuthService authService;
    private final org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;
    private final ObjectMapper mapper;
    private final OAuthStateConsumer stateConsumer;

    @Value("${app.oauth.google.client-id:}") private String googleClientId;
    @Value("${app.oauth.google.client-secret:}") private String googleClientSecret;
    @Value("${app.oauth.github.client-id:}") private String githubClientId;
    @Value("${app.oauth.github.client-secret:}") private String githubClientSecret;
    @Value("${app.public-base-url:http://localhost:8080}") private String backendBaseUrl;
    @Value("${app.frontend-url:http://localhost:3000}") private String frontendUrl;

    @Value("${app.oauth.linkedin.client-id:}") private String linkedinClientId;
    @Value("${app.oauth.linkedin.client-secret:}") private String linkedinClientSecret;

    private String clientId(String provider) {
        return switch (provider) { case "google" -> googleClientId; case "github" -> githubClientId; default -> linkedinClientId; };
    }
    private String clientSecret(String provider) {
        return switch (provider) { case "google" -> googleClientSecret; case "github" -> githubClientSecret; default -> linkedinClientSecret; };
    }
    private volatile HttpClient http;
    private final Map<String, CachedJwks> jwksCache = new java.util.concurrent.ConcurrentHashMap<>();
    private record CachedJwks(JsonNode keys, Instant expiresAt) {}
    private static final Base64.Encoder B64URL = Base64.getUrlEncoder().withoutPadding();

    @Transactional
    public String authorizationUrl(String provider, String requestedReturnTo, User linkUser) {
        provider = providerName(provider);
        if (blank(clientId(provider)) || blank(clientSecret(provider))) {
            throw failure("provider_not_configured", "Đăng nhập qua nhà cung cấp này chưa được cấu hình.");
        }
        String state = randomToken(32), verifier = randomToken(48), nonce = randomToken(32);
        OAuthLoginState row = new OAuthLoginState();
        row.setStateHash(sha256(state)); row.setProvider(provider); row.setCodeVerifier(verifier); row.setNonce(nonce);
        String returnTo = linkUser == null ? validateReturnTo(requestedReturnTo) : (linkUser.getRole() == Role.HR ? "/recruiter/profile" : "/candidate/profile");
        row.setReturnTo(returnTo); row.setLinkUser(linkUser); row.setExpiresAt(Instant.now().plusSeconds(600));
        states.save(row);

        String callback = callback(provider);
        String challenge = B64URL.encodeToString(sha256Bytes(verifier));
        Map<String, String> params = new LinkedHashMap<>();
        params.put("client_id", clientId(provider));
        params.put("redirect_uri", callback); params.put("response_type", "code"); params.put("state", state);
        params.put("code_challenge", challenge); params.put("code_challenge_method", "S256");
        if (provider.equals("google")) {
            params.put("scope", "openid email profile"); params.put("nonce", nonce); params.put("prompt", "select_account");
        } else if (provider.equals("linkedin")) {
            params.put("scope", "openid profile email"); params.put("nonce", nonce);
        } else {
            params.put("scope", "read:user user:email");
        }
        String query = params.entrySet().stream().map(e -> enc(e.getKey()) + "=" + enc(e.getValue())).reduce((a,b) -> a + "&" + b).orElse("");
        return (provider.equals("google") ? "https://accounts.google.com/o/oauth2/v2/auth" : provider.equals("github") ? "https://github.com/login/oauth/authorize" : "https://www.linkedin.com/oauth/v2/authorization") + "?" + query;
    }

    @Transactional
    public CallbackResult callback(String providerValue, String stateValue, String code, String providerError) {
        String provider = providerName(providerValue);

        if (blank(stateValue)) throw failure("invalid_callback", "Phản hồi đăng nhập không hợp lệ. Vui lòng thử lại.");
        String hash = sha256(stateValue); Instant now = Instant.now();
        OAuthLoginState row = states.findById(hash).orElseThrow(() -> failure("invalid_state", "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."));
        if (!stateConsumer.consume(hash, provider, now)) throw failure("invalid_state", "Phiên đăng nhập đã hết hạn hoặc đã được sử dụng.");
        if (!blank(providerError)) {
            if (row.getLinkUser() != null) {
                return new CallbackResult(row.getReturnTo(), null, true, false, provider, "cancelled");
            }
            throw failure("cancelled", "Đăng nhập đã bị hủy hoặc nhà cung cấp từ chối yêu cầu.");
        }
        if (blank(code)) {
            if (row.getLinkUser() != null) {
                return new CallbackResult(row.getReturnTo(), null, true, false, provider, "invalid_callback");
            }
            throw failure("invalid_callback", "Phản hồi đăng nhập thiếu mã xác thực.");
        }
        if (row.getLinkUser() != null && (row.getLinkUser().isDeactivated() || row.getLinkUser().isSuspended())) {
            return new CallbackResult(row.getReturnTo(), null, true, false, provider, "account_disabled");
        }
        Identity identity;
        try {
            identity = provider.equals("google") ? googleIdentity(code, row) : provider.equals("github") ? githubIdentity(code, row) : linkedinIdentity(code, row);
        } catch (OAuthFlowException ex) {
            if (row.getLinkUser() != null) {
                return new CallbackResult(row.getReturnTo(), null, true, false, provider, ex.getReason());
            }
            throw ex;
        }
        Optional<OAuthAccount> linked = accounts.findByProviderAndProviderSubject(provider, identity.subject());
        if (row.getLinkUser() != null) {
            if (linked.isPresent() && !linked.get().getUser().getId().equals(row.getLinkUser().getId())) {
                return new CallbackResult(row.getReturnTo(), null, true, false, provider, "account_conflict");
            }
            if (linked.isEmpty() && accounts.existsByProviderAndUserId(provider, row.getLinkUser().getId())) {
                return new CallbackResult(row.getReturnTo(), null, true, false, provider, "account_conflict");
            }
            if (linked.isEmpty()) { OAuthAccount account = new OAuthAccount(); account.setProvider(provider); account.setProviderSubject(identity.subject()); account.setProviderEmail(identity.email()); account.setProviderLogin(identity.login()); account.setUser(row.getLinkUser()); accounts.save(account); }
            return new CallbackResult(row.getReturnTo(), null, true, false, provider, null);
        }
        User user;
        if (linked.isPresent()) {
            user = linked.get().getUser();
            if (user.isDeactivated() || user.isSuspended()) throw failure("account_disabled", "Tài khoản MidCV hiện không thể đăng nhập.");
            if (!Boolean.TRUE.equals(user.getEmailVerified())) throw failure("email_unverified", "Hãy xác minh email đã đăng ký rồi quay lại đăng nhập.");
        } else {
            Optional<User> existing = blank(identity.email()) ? Optional.empty()
                    : users.findByEmail(identity.email().trim().toLowerCase(Locale.ROOT));
            if (existing.isPresent()) {
                user = existing.get();
                if (!(provider.equals("google") || provider.equals("github")) || !identity.emailVerified()
                        || !Boolean.TRUE.equals(user.getEmailVerified())
                        || (user.getRole() != Role.CANDIDATE && user.getRole() != Role.HR))
                    throw failure("account_conflict", "Không đủ điều kiện tự liên kết. Hãy dùng phương thức đăng nhập hiện có.");
                if (user.isDeactivated() || user.isSuspended())
                    throw failure("account_disabled", "Tài khoản MidCV hiện không thể đăng nhập.");
                if (accounts.existsByProviderAndUserId(provider, user.getId()))
                    throw failure("account_conflict", "Tài khoản đã liên kết với danh tính khác của nhà cung cấp này.");
                OAuthAccount account = new OAuthAccount(); account.setProvider(provider); account.setProviderSubject(identity.subject());
                account.setProviderEmail(identity.email()); account.setProviderLogin(identity.login()); account.setUser(user); accounts.save(account);
            } else {
            String pendingTicket = randomToken(32);
            OAuthPendingRegistration pending = new OAuthPendingRegistration();
            pending.setTicketHash(sha256(pendingTicket)); pending.setProvider(provider);
            pending.setProviderSubject(identity.subject()); pending.setProviderLogin(identity.login());
            pending.setDisplayName(nonBlank(identity.name(), identity.login()));
            pending.setProviderEmail(identity.email()); pending.setEmailVerified(identity.emailVerified());
            pending.setExpiresAt(now.plusSeconds(600)); pendingRegistrations.save(pending);
            return new CallbackResult(row.getReturnTo(), pendingTicket, false, true, provider, null);
            }
        }
        String ticket = randomToken(32);
        OAuthLoginTicket loginTicket = new OAuthLoginTicket(); loginTicket.setTicketHash(sha256(ticket)); loginTicket.setUser(user); loginTicket.setExpiresAt(now.plusSeconds(60)); tickets.save(loginTicket);
        return new CallbackResult(row.getReturnTo(), ticket, false, false, provider, null);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> registrationProfile(String rawTicket) {
        OAuthPendingRegistration pending = pendingRegistration(rawTicket);
        return Map.of("email", nonNull(pending.getProviderEmail()), "fullName", nonNull(pending.getDisplayName()),
                "emailVerified", pending.isEmailVerified(), "provider", pending.getProvider());
    }

    private OAuthPendingRegistration pendingRegistration(String rawTicket) {
        if (blank(rawTicket)) throw failure("completion_expired", "Yêu cầu đăng ký đã hết hạn.");
        OAuthPendingRegistration pending = pendingRegistrations.findById(sha256(rawTicket))
                .orElseThrow(() -> failure("completion_expired", "Yêu cầu đăng ký đã hết hạn. Hãy thử lại."));
        if (pending.getConsumedAt() != null || !pending.getExpiresAt().isAfter(Instant.now()))
            throw failure("completion_expired", "Yêu cầu đăng ký đã hết hạn hoặc đã được dùng.");
        return pending;
    }

    private static String nonNull(String value) { return value == null ? "" : value; }

    @Transactional
    public Map<String, String> completeRegistration(String rawTicket, String emailValue, String fullName, String roleValue, String companyName) {
        OAuthPendingRegistration pending = pendingRegistration(rawTicket);
        if (!"CANDIDATE".equals(roleValue) && !"HR".equals(roleValue))
            throw failure("completion_invalid", "Chọn vai trò Ứng viên hoặc Nhà tuyển dụng.");
        if (blank(fullName) || fullName.length() > 255 || ("HR".equals(roleValue) && (blank(companyName) || companyName.length() > 255)))
            throw failure("completion_invalid", "Nhập họ tên và tên doanh nghiệp khi đăng ký Nhà tuyển dụng.");
        String email = pending.isEmailVerified() ? pending.getProviderEmail() : emailValue;
        if (blank(email)) throw failure("completion_invalid", "Nhập email hợp lệ để hoàn tất đăng ký.");
        email = email.trim().toLowerCase(Locale.ROOT);
        String hash = sha256(rawTicket); Instant now = Instant.now();
        if (pendingRegistrations.consume(hash, now) != 1) throw failure("completion_expired", "Yêu cầu đăng ký đã hết hạn hoặc đã được dùng.");
        if (users.existsByEmail(email)) throw failure("account_conflict", "Email này đã có tài khoản MidCV. Hãy đăng nhập bằng tài khoản hiện có và liên kết nhà cung cấp trong hồ sơ.");
        if (accounts.findByProviderAndProviderSubject(pending.getProvider(), pending.getProviderSubject()).isPresent())
            throw failure("account_conflict", "Danh tính nhà cung cấp đã được liên kết. Hãy đăng nhập lại.");
        if ("HR".equals(roleValue)) {
            RegisterRecruiterRequest request = new RegisterRecruiterRequest();
            request.setEmail(email); request.setFullName(fullName.trim()); request.setPassword(randomToken(48)); request.setCompanyName(companyName.trim());
            authService.registerRecruiter(request, pending.isEmailVerified());
        } else {
            RegisterCandidateRequest request = new RegisterCandidateRequest();
            request.setEmail(email); request.setFullName(fullName.trim()); request.setPassword(randomToken(48));
            authService.registerCandidate(request, pending.isEmailVerified());
        }
        User user = users.findByEmail(email).orElseThrow(() -> failure("provider_error", "Không thể tạo tài khoản. Vui lòng thử lại."));
        OAuthAccount account = new OAuthAccount(); account.setProvider(pending.getProvider()); account.setProviderSubject(pending.getProviderSubject()); account.setProviderEmail(pending.getProviderEmail()); account.setProviderLogin(pending.getProviderLogin()); account.setUser(user); accounts.save(account);
        if (!pending.isEmailVerified()) return Map.of("email", email, "status", "EMAIL_VERIFICATION_REQUIRED");
        String ticket = randomToken(32);
        OAuthLoginTicket loginTicket = new OAuthLoginTicket(); loginTicket.setTicketHash(sha256(ticket)); loginTicket.setUser(user); loginTicket.setExpiresAt(now.plusSeconds(60)); tickets.save(loginTicket);
        return Map.of("email", email, "status", "READY", "ticket", ticket);
    }

    @Transactional
    public JwtResponse redeem(String rawTicket) {
        if (blank(rawTicket)) throw failure("invalid_ticket", "Vé đăng nhập không hợp lệ hoặc đã hết hạn.");
        String hash = sha256(rawTicket); Instant now = Instant.now();
        OAuthLoginTicket ticket = tickets.findWithUser(hash).orElseThrow(() -> failure("invalid_ticket", "Vé đăng nhập không hợp lệ hoặc đã hết hạn."));
        if (tickets.redeem(hash, now) != 1) throw failure("invalid_ticket", "Vé đăng nhập đã hết hạn hoặc đã được sử dụng.");
        User user = ticket.getUser();
        if (user.isDeactivated() || user.isSuspended() || !Boolean.TRUE.equals(user.getEmailVerified())) throw failure("account_disabled", "Tài khoản hiện không thể đăng nhập.");
        return authService.buildJwtResponse(user);
    }

    private Identity googleIdentity(String code, OAuthLoginState state) {
        JsonNode token = postForm("https://oauth2.googleapis.com/token", Map.of("code", code, "client_id", googleClientId, "client_secret", googleClientSecret, "redirect_uri", callback("google"), "grant_type", "authorization_code", "code_verifier", state.getCodeVerifier()));
        String idToken = token.path("id_token").asText("");
        JsonNode claims = verifyGoogleIdToken(idToken, state.getNonce());
        if (!claims.path("email_verified").asBoolean(false)) throw failure("email_unverified", "Google không xác nhận email này. Hãy chọn tài khoản Google có email đã xác minh.");
        return new Identity(claims.path("sub").asText(), claims.path("email").asText(), true, claims.path("name").asText(), "");
    }

    private Identity githubIdentity(String code, OAuthLoginState state) {
        JsonNode token = postForm("https://github.com/login/oauth/access_token", Map.of("code", code, "client_id", githubClientId, "client_secret", githubClientSecret, "redirect_uri", callback("github"), "code_verifier", state.getCodeVerifier()));
        String accessToken = token.path("access_token").asText("");
        if (accessToken.isBlank()) throw failure("provider_error", "GitHub không hoàn tất xác thực. Vui lòng thử lại.");
        JsonNode user = getJson("https://api.github.com/user", accessToken);
        String email = "";
        JsonNode emails = getJson("https://api.github.com/user/emails", accessToken);
        if (emails.isArray()) for (JsonNode item : emails) if (item.path("primary").asBoolean() && item.path("verified").asBoolean()) { email = item.path("email").asText(""); break; }
        String subject = user.path("id").asText("");
        if (subject.isBlank()) throw failure("provider_error", "GitHub không trả về định danh hợp lệ.");
        return new Identity(subject, email, !email.isBlank(), user.path("name").asText(""), user.path("login").asText(""));
    }

    private Identity linkedinIdentity(String code, OAuthLoginState state) {
        JsonNode token = postForm("https://www.linkedin.com/oauth/v2/accessToken", Map.of(
                "code", code, "client_id", linkedinClientId, "client_secret", linkedinClientSecret,
                "redirect_uri", callback("linkedin"), "grant_type", "authorization_code",
                "code_verifier", state.getCodeVerifier()));
        JsonNode claims = verifyOidcIdToken(token.path("id_token").asText(""), state.getNonce(),
                linkedinClientId, "https://www.linkedin.com/oauth/openid/jwks", Set.of("https://www.linkedin.com"));
        // Missing/unverified email uses MidCV's own verification flow, never automatic linking.
        String email = claims.path("email_verified").asBoolean(false) ? claims.path("email").asText("") : "";
        return new Identity(claims.path("sub").asText(), email, !email.isBlank(), claims.path("name").asText(""), "");
    }

    private JsonNode verifyGoogleIdToken(String token, String expectedNonce) {
        return verifyOidcIdToken(token, expectedNonce, googleClientId,
                "https://www.googleapis.com/oauth2/v3/certs", Set.of("https://accounts.google.com", "accounts.google.com"));
    }

    private JsonNode verifyOidcIdToken(String token, String expectedNonce, String audience, String jwksUrl, Set<String> issuers) {
        try {
            String[] parts = token.split("\\."); if (parts.length != 3) throw new IllegalArgumentException();
            JsonNode header = mapper.readTree(Base64.getUrlDecoder().decode(parts[0]));
            JsonNode claims = mapper.readTree(Base64.getUrlDecoder().decode(parts[1]));
            if (!"RS256".equals(header.path("alg").asText())) throw new IllegalArgumentException();
            JsonNode keys = verificationKeys(jwksUrl, header.path("kid").asText());
            JsonNode jwk = null; for (JsonNode candidate : keys) if (candidate.path("kid").asText().equals(header.path("kid").asText())) { jwk = candidate; break; }
            if (jwk == null) throw new IllegalArgumentException();
            BigInteger modulus = new BigInteger(1, Base64.getUrlDecoder().decode(jwk.path("n").asText()));
            BigInteger exponent = new BigInteger(1, Base64.getUrlDecoder().decode(jwk.path("e").asText()));
            RSAPublicKey key = (RSAPublicKey) KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(modulus, exponent));
            Signature verifier = Signature.getInstance("SHA256withRSA"); verifier.initVerify(key); verifier.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
            if (!verifier.verify(Base64.getUrlDecoder().decode(parts[2]))) throw new IllegalArgumentException();
            String issuer = claims.path("iss").asText();
            boolean audienceMatches = claims.path("aud").isTextual() ? audience.equals(claims.path("aud").asText()) : iterableContains(claims.path("aud"), audience);
            if (!issuers.contains(issuer) || !audienceMatches || claims.path("exp").asLong(0) <= Instant.now().getEpochSecond() || !expectedNonce.equals(claims.path("nonce").asText())) throw new IllegalArgumentException();
            if (claims.path("sub").asText("").isBlank() || blank(expectedNonce)) throw new IllegalArgumentException();
            if (claims.has("azp") && !audience.equals(claims.path("azp").asText())) throw new IllegalArgumentException();
            if (claims.path("aud").isArray() && claims.path("aud").size() > 1 && !audience.equals(claims.path("azp").asText())) throw new IllegalArgumentException();
            return claims;
        } catch (OAuthFlowException e) { throw e; }
        catch (Exception e) { throw failure("invalid_identity", "Không thể xác minh phản hồi đăng nhập từ nhà cung cấp. Vui lòng thử lại."); }
    }

    private JsonNode verificationKeys(String url, String kid) {
        CachedJwks cached = jwksCache.get(url);
        if (cached != null && cached.expiresAt().isAfter(Instant.now())) {
            for (JsonNode key : cached.keys()) if (kid.equals(key.path("kid").asText())) return cached.keys();
        }
        OAuthFlowException last = null;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                JsonNode keys = getJson(url, null).path("keys");
                if (!keys.isArray() || keys.isEmpty()) throw failure("invalid_identity", "Nhà cung cấp không trả khóa xác minh hợp lệ.");
                jwksCache.put(url, new CachedJwks(keys, Instant.now().plusSeconds(300)));
                return keys;
            } catch (OAuthFlowException e) {
                if (!"provider_unavailable".equals(e.getReason())) throw e;
                last = e;
            }
        }
        throw last;
    }

    private JsonNode postForm(String url, Map<String, String> form) {
        try {
            String body = form.entrySet().stream().map(e -> enc(e.getKey()) + "=" + enc(e.getValue())).reduce((a,b) -> a + "&" + b).orElse("");
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url)).timeout(java.time.Duration.ofSeconds(12)).header("Accept", "application/json").header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(body));
            JsonNode response = parseResponse(httpClient().send(request.build(), HttpResponse.BodyHandlers.ofString()));
            if (!response.isObject()) {
                throw failure("provider_error", "Nhà cung cấp trả về phản hồi xác thực không hợp lệ.");
            }
            return response;
        } catch (OAuthFlowException e) {
            throw e;
        } catch (Exception e) {
            logProviderFailure(url, e);
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw failure("provider_unavailable", "Không thể kết nối nhà cung cấp đăng nhập. Vui lòng thử lại sau.");
        }
    }
    private JsonNode getJson(String url, String bearer) {
        try {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url)).timeout(java.time.Duration.ofSeconds(12)).header("Accept", "application/json");
            if (bearer != null) request.header("Authorization", "Bearer " + bearer);
            return parseResponse(httpClient().send(request.GET().build(), HttpResponse.BodyHandlers.ofString()));
        } catch (OAuthFlowException e) {
            throw e;
        } catch (Exception e) {
            logProviderFailure(url, e);
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw failure("provider_unavailable", "Không thể xác minh tài khoản với nhà cung cấp. Vui lòng thử lại sau.");
        }
    }
    private JsonNode parseResponse(HttpResponse<String> response) throws Exception {
        int status = response.statusCode();
        System.err.printf("[OAuth] %s%s -> HTTP %d, Content-Type=%s%n",
                response.uri().getHost(), response.uri().getPath(), status,
                response.headers().firstValue("Content-Type").orElse("(missing)"));
        if (status == 408 || status == 429 || status >= 500) {
            throw failure("provider_unavailable", "Nhà cung cấp đăng nhập tạm thời không khả dụng. Vui lòng thử lại sau.");
        }
        if (status < 200 || status >= 300) {
            throw failure("provider_error", "Nhà cung cấp từ chối yêu cầu xác thực. Vui lòng bắt đầu lại.");
        }
        try {
            JsonNode body = mapper.readTree(response.body());
            if (body != null && body.isContainerNode()) return body;
        } catch (com.fasterxml.jackson.core.JsonProcessingException ignored) {
            // Provider bodies can contain authorization material.
        }
        throw failure("provider_error", "Nhà cung cấp trả về phản hồi xác thực không hợp lệ.");
    }

    private static void logProviderFailure(String url, Exception error) {
        URI endpoint = URI.create(url);
        System.err.printf("[OAuth] %s%s failed: %s (cause: %s)%n",
                endpoint.getHost(), endpoint.getPath(), error.getClass().getSimpleName(),
                error.getCause() == null ? "-" : error.getCause().getClass().getSimpleName());
    }
    private HttpClient httpClient() { HttpClient current = http; if (current == null) synchronized (this) { current = http; if (current == null) http = current = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build(); } return current; }
    private static boolean iterableContains(JsonNode array, String value) { if (array.isArray()) for (JsonNode item : array) if (item.asText().equals(value)) return true; return false; }
    private static String providerName(String value) { if ("google".equalsIgnoreCase(value) || "github".equalsIgnoreCase(value) || "linkedin".equalsIgnoreCase(value)) return value.toLowerCase(Locale.ROOT); throw failure("unsupported_provider", "Nhà cung cấp đăng nhập không được hỗ trợ."); }
    private String callback(String provider) { return backendBaseUrl.replaceAll("/+$", "") + "/api/v1/auth/oauth/" + provider + "/callback"; }
    private String validateReturnTo(String path) { if (blank(path)) return "/candidate"; try { URI uri = URI.create(path); if (!path.startsWith("/") || path.startsWith("//") || path.contains("\\") || uri.isAbsolute() || uri.getHost() != null || path.chars().anyMatch(Character::isISOControl)) return "/candidate"; return uri.toString(); } catch (Exception e) { return "/candidate"; } }
    private String frontendRedirect(String returnTo, String ticket, boolean linked, boolean completionRequired, String provider, String linkErrorReason) {
        String origin = frontendUrl.replaceAll("/+$", "");
        String path = linked ? returnTo : (completionRequired ? "/oauth/complete" : "/oauth/callback");
        String query;
        if (linked) {
            String sep = path.contains("?") ? "&" : "?";
            query = blank(linkErrorReason)
                    ? sep + "linked=1&provider=" + enc(provider)
                    : sep + "linkError=1&provider=" + enc(provider) + "&reason=" + enc(linkErrorReason);
        } else {
            query = "?ticket=" + enc(ticket) + "&next=" + enc(returnTo);
        }
        return origin + path + query;
    }
    public String redirectFor(CallbackResult result) { return frontendRedirect(result.returnTo(), result.ticket(), result.linked(), result.completionRequired(), result.provider(), result.linkErrorReason()); }
    private static String randomToken(int bytes) { byte[] data = new byte[bytes]; new java.security.SecureRandom().nextBytes(data); return B64URL.encodeToString(data); }
    private static String sha256(String value) { return HexFormat.of().formatHex(sha256Bytes(value)); }
    private static byte[] sha256Bytes(String value) { return sha256Bytes(value.getBytes(StandardCharsets.UTF_8)); }
    private static byte[] sha256Bytes(byte[] value) { try { return MessageDigest.getInstance("SHA-256").digest(value); } catch (Exception e) { throw new IllegalStateException(e); } }
    private static String enc(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8); }
    private static boolean blank(String value) { return value == null || value.isBlank(); }
    private static String nonBlank(String... values) { for (String value : values) if (!blank(value)) return value; return ""; }
    private static OAuthFlowException failure(String code, String message) { return new OAuthFlowException(code, message); }
    public String errorRedirect(String reason) { Set<String> allowed = Set.of("cancelled", "invalid_callback", "invalid_state", "provider_not_configured", "provider_error", "provider_unavailable", "invalid_identity", "email_unverified", "email_required", "account_conflict", "account_disabled", "unsupported_provider", "invalid_ticket", "completion_invalid", "completion_expired"); return frontendUrl.replaceAll("/+$", "") + "/login?oauth_error=" + (allowed.contains(reason) ? reason : "provider_error"); }
    public boolean isGithubOwned(UUID userId, String username) { if (blank(username)) return false; return accounts.findByProviderAndUserId("github", userId).map(a -> a.getProviderLogin() != null && a.getProviderLogin().equalsIgnoreCase(username)).orElse(false); }
    public boolean matchesGithubIdentity(UUID userId, String username, String subject) {
        if (blank(username) || blank(subject)) return false;
        return accounts.findByProviderAndUserId("github", userId)
                .map(a -> subject.equals(a.getProviderSubject()) && username.equalsIgnoreCase(a.getProviderLogin()))
                .orElse(false);
    }
    public Map<String, Object> githubConnection(UUID userId) {
        Optional<OAuthAccount> linked = accounts.findByProviderAndUserId("github", userId);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("connected", linked.isPresent());
        result.put("login", linked.map(OAuthAccount::getProviderLogin).orElse(null));
        result.put("ownershipVerified", linked.isPresent());
        result.put("scanScope", "PUBLIC_PROFILE_ONLY");
        return result;
    }
    public Map<String, Object> connections(UUID userId) {
        List<OAuthAccount> linkedAccounts = accounts.findByUserId(userId);
        Map<String, OAuthAccount> byProvider = new LinkedHashMap<>();
        for (OAuthAccount account : linkedAccounts) {
            if (account.getProvider() != null) {
                byProvider.putIfAbsent(account.getProvider().toLowerCase(Locale.ROOT), account);
            }
        }
        Map<String, Object> result = new LinkedHashMap<>();
        for (String provider : List.of("github", "google", "linkedin")) {
            OAuthAccount account = byProvider.get(provider);
            boolean configured = !blank(clientId(provider)) && !blank(clientSecret(provider));
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("connected", account != null);
            entry.put("configured", configured);
            entry.put("login", account != null ? account.getProviderLogin() : null);
            entry.put("email", account != null ? account.getProviderEmail() : null);
            if ("github".equals(provider)) {
                entry.put("ownershipVerified", account != null);
            }
            result.put(provider, entry);
        }
        return result;
    }
    public record CallbackResult(String returnTo, String ticket, boolean linked, boolean completionRequired, String provider, String linkErrorReason) {}
    private record Identity(String subject, String email, boolean emailVerified, String name, String login) {}
}
