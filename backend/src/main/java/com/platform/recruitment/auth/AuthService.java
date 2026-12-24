package com.platform.recruitment.auth;

import com.platform.recruitment.document.Documents;

import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.candidate.CandidateTargetIndustry;
import com.platform.recruitment.candidate.CandidateTargetIndustryRepository;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyRepository;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.email.EmailService;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import com.platform.recruitment.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {
    public static final String REGISTRATION_ACKNOWLEDGEMENT = "Nếu địa chỉ email đủ điều kiện đăng ký, midCV sẽ gửi hướng dẫn xác thực tài khoản. Nếu bạn đã có tài khoản, hãy đăng nhập hoặc sử dụng chức năng quên mật khẩu.";
    public static final String RESEND_ACKNOWLEDGEMENT = "Nếu email đủ điều kiện, midCV sẽ gửi hướng dẫn xác thực. Vui lòng kiểm tra hộp thư của bạn.";

    private final UserRepository userRepository;
    private final CandidateProfileRepository candidateProfileRepository;
    private final CandidateTargetIndustryRepository candidateTargetIndustryRepository;
    private final CompanyRepository companyRepository;
    private final RecruiterProfileRepository recruiterProfileRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider tokenProvider;
    private final EmailService emailService;
    private final AuthSessionService sessions;

    @Transactional(readOnly = true)
    public EmailCheckResponse checkEmail(String email) {
        String normalizedEmail = InputSecurityValidator.normalizeAndValidateEmail(email);
        return EmailCheckResponse.builder()
                .email(normalizedEmail)
                .exists(false)
                .status("AVAILABLE")
                .build();
    }

    @Transactional
    public RegisterResponse registerCandidate(
            RegisterCandidateRequest request
    ) {
        return registerCandidate(request, false);
    }

    RegisterResponse registerCandidate(RegisterCandidateRequest request, boolean providerVerified) {
        String normalizedEmail = InputSecurityValidator.normalizeAndValidateEmail(request.getEmail());
        String normalizedName = InputSecurityValidator.normalizeAndValidateFullName(request.getFullName());
        Integer validatedAge = InputSecurityValidator.validateAge(request.getAge());
        List<String> industries = InputSecurityValidator.normalizeAndValidateIndustries(
                request.getTargetIndustry(), request.getTargetIndustries());
        if (!providerVerified) {
            InputSecurityValidator.validateNewPassword(request.getPassword(), normalizedEmail, normalizedName);
        }

        String encodedPassword = passwordEncoder.encode(request.getPassword());
        if (userRepository.existsByEmail(normalizedEmail)) return duplicateRegistrationResponse(normalizedEmail);

        User user = User.builder()
                .email(normalizedEmail)
                .passwordHash(encodedPassword)
                .role(Role.CANDIDATE)
                .isActive(true)
                .emailVerified(providerVerified)
                .build();

        User savedUser = userRepository.saveAndFlush(user);

        String primaryIndustry = industries.isEmpty() ? null : industries.get(0);

        CandidateProfile candidateProfile =
                CandidateProfile.builder()
                        .user(savedUser)
                        .fullName(normalizedName)
                        .age(validatedAge)
                        .targetIndustry(primaryIndustry)
                        .build();

        CandidateProfile savedCandidateProfile =
                candidateProfileRepository.save(candidateProfile);

        for (int index = 0; index < industries.size(); index++) {
            CandidateTargetIndustry targetIndustry =
                    CandidateTargetIndustry.builder()
                            .candidate(savedCandidateProfile)
                            .industryName(industries.get(index))
                            .isPrimary(index == 0)
                            .build();
            candidateTargetIndustryRepository.save(targetIndustry);
        }

        String token =
                providerVerified ? null : generateAndScheduleVerificationEmail(savedUser);

        return RegisterResponse.builder()
                .message(
                        "Registration successful. "
                                + "Please verify your email before logging in."
                )
                .email(savedUser.getEmail())
                .emailVerified(providerVerified)
                .devVerificationToken(emailService instanceof com.platform.recruitment.email.MockEmailService ? token : null)
                .build();
    }

    @Transactional
    public RegisterResponse registerRecruiter(
            RegisterRecruiterRequest request
    ) {
        return registerRecruiter(request, false);
    }

    RegisterResponse registerRecruiter(RegisterRecruiterRequest request, boolean providerVerified) {
        String normalizedEmail = InputSecurityValidator.normalizeAndValidateEmail(request.getEmail());
        String normalizedName = InputSecurityValidator.normalizeAndValidateFullName(request.getFullName());
        if (!providerVerified) {
            InputSecurityValidator.validateNewPassword(request.getPassword(), normalizedEmail, normalizedName);
        }

        String encodedPassword = passwordEncoder.encode(request.getPassword());
        if (userRepository.existsByEmail(normalizedEmail)) return duplicateRegistrationResponse(normalizedEmail);

        User user = User.builder()
                .email(normalizedEmail)
                .passwordHash(encodedPassword)
                .role(Role.HR)
                .isActive(true)
                .emailVerified(providerVerified)
                .build();

        User savedUser = userRepository.saveAndFlush(user);

        Company company = Company.builder()
                .name(request.getCompanyName() == null ? null : request.getCompanyName().trim())
                .taxCode(request.getCompanyTaxCode())
                .contactPhone(request.getPhone())
                .address(request.getCompanyAddress())
                .website(request.getCompanyWebsite())
                .industry(request.getCompanyIndustry())
                .verificationStatus(CompanyVerification.PENDING)
                .build();

        Company savedCompany = companyRepository.save(company);

        RecruiterProfile recruiterProfile =
                RecruiterProfile.builder()
                        .user(savedUser)
                        .company(savedCompany)
                        .fullName(normalizedName)
                        .build();

        recruiterProfileRepository.save(recruiterProfile);

        String token =
                providerVerified ? null : generateAndScheduleVerificationEmail(savedUser);

        return RegisterResponse.builder()
                .message(
                        "Registration successful. "
                                + "Please verify your email before logging in."
                )
                .email(savedUser.getEmail())
                .emailVerified(providerVerified)
                .devVerificationToken(emailService instanceof com.platform.recruitment.email.MockEmailService ? token : null)
                .build();
    }

    static RegisterResponse duplicateRegistrationResponse(String email) {
        return registrationAcknowledgementResponse(email);
    }

    static RegisterResponse registrationAcknowledgementResponse(String email) {
        return RegisterResponse.builder().message(REGISTRATION_ACKNOWLEDGEMENT)
                .email(email == null ? null : email.trim().toLowerCase(java.util.Locale.ROOT))
                .emailVerified(false).devVerificationToken(null).build();
    }

    static boolean isEmailUniqueConstraintViolation(Throwable error) {
        for (Throwable cause = error; cause != null && cause.getCause() != cause; cause = cause.getCause()) {
            if (cause instanceof org.hibernate.exception.ConstraintViolationException violation
                    && "users_email_key".equalsIgnoreCase(violation.getConstraintName())) return true;
            if (cause instanceof java.sql.SQLException sql && "23505".equals(sql.getSQLState())
                    && sql.getMessage() != null
                    && sql.getMessage().toLowerCase(java.util.Locale.ROOT).contains("users_email_key")) return true;
        }
        return false;
    }

    @Transactional
    public String verifyEmail(String token) {
        EmailVerificationToken verificationToken =
                emailVerificationTokenRepository
                        .findByTokenHash(Documents.shaHex(token))
                        .orElseThrow(
                                () -> new CustomException(
                                        ErrorCode.TOKEN_INVALID,
                                        "Invalid verification token."
                                )
                        );

        if (verificationToken.getUsedAt() != null) {
            throw new CustomException(
                    ErrorCode.TOKEN_INVALID,
                    "Verification token has already been used."
            );
        }

        if (
                verificationToken.getExpiresAt()
                        .isBefore(ZonedDateTime.now())
        ) {
            throw new CustomException(
                    ErrorCode.TOKEN_EXPIRED,
                    "Verification token has expired. "
                            + "Please request a new one."
            );
        }

        User user = verificationToken.getUser();
        user.setEmailVerified(true);
        userRepository.save(user);

        verificationToken.setUsedAt(ZonedDateTime.now());
        emailVerificationTokenRepository.save(verificationToken);

        log.info(
                "Successfully verified email for userId={}",
                user.getId()
        );

        return "Email has been verified successfully. "
                + "You may now log in.";
    }

    @Transactional
    public String resendVerification(String email) {
        String normalizedEmail = InputSecurityValidator.normalizeAndValidateEmail(email);
        Optional<User> userOptional = userRepository.findByEmail(normalizedEmail);
        if (userOptional.isPresent()) {
            User user = userOptional.get();
            if (!Boolean.TRUE.equals(user.getEmailVerified())) {
                Optional<EmailVerificationToken> lastToken = emailVerificationTokenRepository
                        .findTopByUserIdOrderByCreatedAtDesc(user.getId());
                boolean cooldownElapsed = lastToken.isEmpty()
                        || lastToken.get().getCreatedAt() == null
                        || !lastToken.get().getCreatedAt().isAfter(ZonedDateTime.now().minusSeconds(60));
                if (cooldownElapsed) generateAndScheduleVerificationEmail(user);
            }
        }
        return RESEND_ACKNOWLEDGEMENT;
    }
    @Transactional
    public JwtResponse login(LoginRequest request) {
        String normalizedEmail = InputSecurityValidator.normalizeAndValidateEmail(request.getEmail());
        User user = userRepository
                .findByEmail(normalizedEmail)
                .orElseThrow(
                        () -> new CustomException(
                                ErrorCode.AUTHENTICATION_FAILED,
                                "Invalid email or password."
                        )
                );

        if (
                !passwordEncoder.matches(
                        request.getPassword(),
                        user.getPasswordHash()
                )
        ) {
            throw new CustomException(
                    ErrorCode.AUTHENTICATION_FAILED,
                    "Invalid email or password."
            );
        }

        if (passwordEncoder.upgradeEncoding(user.getPasswordHash())) {
            user.setPasswordHash(passwordEncoder.encode(request.getPassword()));
            userRepository.save(user);
        }

        if (!Boolean.TRUE.equals(user.getIsActive())) {
            throw new CustomException(
                    ErrorCode.ACCESS_DENIED,
                    "Account is disabled."
            );
        }

        if (!Boolean.TRUE.equals(user.getEmailVerified())) {
            throw new CustomException(
                    ErrorCode.EMAIL_NOT_VERIFIED,
                    "Email is not verified. "
                            + "Please verify your email before logging in."
            );
        }

        return buildJwtResponse(user);
    }

    /**
     * Tạo verification token trong transaction hiện tại và chỉ gửi email
     * sau khi transaction đã commit thành công.
     *
     * Điều này ngăn trường hợp email được gửi nhưng User hoặc token sau đó
     * bị rollback do lỗi database.
     */
    private String generateAndScheduleVerificationEmail(
            User user
    ) {
        String token = UUID.randomUUID().toString();

        EmailVerificationToken verificationToken =
                EmailVerificationToken.builder()
                        .user(user)
                        .tokenHash(Documents.shaHex(token))
                        .expiresAt(
                                ZonedDateTime.now().plusHours(24)
                        )
                        .build();

        emailVerificationTokenRepository.save(verificationToken);

        String recipientEmail = user.getEmail();
        UUID userId = user.getId();

        if (
                TransactionSynchronizationManager
                        .isSynchronizationActive()
        ) {
            TransactionSynchronizationManager
                    .registerSynchronization(
                            new TransactionSynchronization() {
                                @Override
                                public void afterCommit() {
                                    sendVerificationEmailSafely(
                                            userId,
                                            recipientEmail,
                                            token
                                    );
                                }
                            }
                    );
        } else {
            /*
             * Trường hợp helper được gọi ngoài transaction,
             * thường chỉ xuất hiện trong unit test hoặc lời gọi đặc biệt.
             */
            sendVerificationEmailSafely(
                    userId,
                    recipientEmail,
                    token
            );
        }

        return token;
    }

    /**
     * Gửi email nhưng không làm rollback dữ liệu đã commit nếu dịch vụ email
     * tạm thời không khả dụng. Người dùng vẫn có thể dùng chức năng gửi lại.
     */
    private void sendVerificationEmailSafely(
            UUID userId,
            String recipientEmail,
            String token
    ) {
        try {
            emailService.sendVerificationEmail(
                    recipientEmail,
                    token
            );
        } catch (Exception exception) {
            log.error(
                    "Verification email could not be sent for userId={}",
                    userId,
                    exception
            );
        }
    }

    JwtResponse buildJwtResponse(User user) {
        return sessions.create(user);
    }
}
