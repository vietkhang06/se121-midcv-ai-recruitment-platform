package com.platform.recruitment.auth;

import com.platform.recruitment.common.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private AuthRateLimiter rateLimiter;

    @Autowired(required = false)
    public void setRateLimiter(AuthRateLimiter rateLimiter) {
        this.rateLimiter = rateLimiter;
    }

    @GetMapping("/check-email")
    public ResponseEntity<ApiResponse<String>> checkEmail(HttpServletRequest servletRequest) {
        if (rateLimiter != null) {
            rateLimiter.checkAllowed("check-email", servletRequest.getRemoteAddr(), 15, Duration.ofMinutes(1));
        }
        String message = AuthService.REGISTRATION_ACKNOWLEDGEMENT;
        return ResponseEntity.ok(ApiResponse.success(message, message));
    }

    @PostMapping("/register/candidate")
    public ResponseEntity<ApiResponse<RegisterResponse>> registerCandidate(
            @Valid @RequestBody RegisterCandidateRequest request,
            HttpServletRequest servletRequest) {
        if (rateLimiter != null) {
            rateLimiter.checkAllowed("register", servletRequest.getRemoteAddr(), 10, Duration.ofMinutes(5));
        }
        try { authService.registerCandidate(request); }
        catch (org.springframework.dao.DataIntegrityViolationException ex) {
            if (!AuthService.isEmailUniqueConstraintViolation(ex)) throw ex;
        }
        RegisterResponse response = AuthService.registrationAcknowledgementResponse(request.getEmail());
        return new ResponseEntity<>(ApiResponse.success(AuthService.REGISTRATION_ACKNOWLEDGEMENT, response), HttpStatus.CREATED);
    }

    @PostMapping("/register/recruiter")
    public ResponseEntity<ApiResponse<RegisterResponse>> registerRecruiter(
            @Valid @RequestBody RegisterRecruiterRequest request,
            HttpServletRequest servletRequest) {
        if (rateLimiter != null) {
            rateLimiter.checkAllowed("register", servletRequest.getRemoteAddr(), 10, Duration.ofMinutes(5));
        }
        try { authService.registerRecruiter(request); }
        catch (org.springframework.dao.DataIntegrityViolationException ex) {
            if (!AuthService.isEmailUniqueConstraintViolation(ex)) throw ex;
        }
        RegisterResponse response = AuthService.registrationAcknowledgementResponse(request.getEmail());
        return new ResponseEntity<>(ApiResponse.success(AuthService.REGISTRATION_ACKNOWLEDGEMENT, response), HttpStatus.CREATED);
    }

    @PostMapping("/verify-email")
    public ResponseEntity<ApiResponse<String>> verifyEmail(@Valid @RequestBody VerifyEmailRequest request) {
        String message = authService.verifyEmail(request.getToken());
        return ResponseEntity.ok(ApiResponse.success(message, message));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<ApiResponse<String>> resendVerification(
            @Valid @RequestBody ResendVerificationRequest request,
            HttpServletRequest servletRequest) {
        if (rateLimiter != null) {
            rateLimiter.checkAllowed("resend", servletRequest.getRemoteAddr(), 5, Duration.ofMinutes(5));
        }
        String message = authService.resendVerification(request.getEmail());
        return ResponseEntity.ok(ApiResponse.success(message, message));
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<JwtResponse>> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest servletRequest) {
        String ip = servletRequest.getRemoteAddr();
        String key = ip + ":" + (request.getEmail() == null ? "" : request.getEmail().trim().toLowerCase(java.util.Locale.ROOT));
        if (rateLimiter != null) {
            rateLimiter.checkAllowed("login-attempt", key, 10, Duration.ofMinutes(5));
        }
        JwtResponse response = authService.login(request);
        if (rateLimiter != null) {
            rateLimiter.reset("login-attempt", key);
        }
        return ResponseEntity.ok(ApiResponse.success("Login successful", response));
    }
}
