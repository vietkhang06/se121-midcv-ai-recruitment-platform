package com.platform.recruitment;

import com.platform.recruitment.auth.*;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import java.util.List;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.company.CompanyRepository;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.email.EmailService;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import com.platform.recruitment.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.ZonedDateTime;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private CandidateProfileRepository candidateProfileRepository;

    @Mock
    private com.platform.recruitment.candidate.CandidateTargetIndustryRepository candidateTargetIndustryRepository;

    @Mock
    private CompanyRepository companyRepository;

    @Mock
    private RecruiterProfileRepository recruiterProfileRepository;

    @Mock
    private EmailVerificationTokenRepository emailVerificationTokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtTokenProvider tokenProvider;

    @Mock
    private EmailService emailService;

    @Mock
    private com.platform.recruitment.auth.AuthSessionService sessions;

    @InjectMocks
    private AuthService authService;

    private User candidateUser;

    @BeforeEach
    void setUp() {
        candidateUser = User.builder()
                .email("candidate@example.com")
                .passwordHash("hashed_password")
                .role(Role.CANDIDATE)
                .isActive(true)
                .emailVerified(true)
                .build();
        candidateUser.setId(UUID.randomUUID());
    }

    @Test
    void testCheckEmail_Available() {
        EmailCheckResponse response = authService.checkEmail("new@example.com");

        assertNotNull(response);
        assertFalse(response.isExists());
        assertEquals("AVAILABLE", response.getStatus());
    }

    @Test
    void testCheckEmail_AlreadyExists() {
        EmailCheckResponse response = authService.checkEmail("candidate@example.com");

        assertNotNull(response);
        assertFalse(response.isExists());
        assertEquals("AVAILABLE", response.getStatus());
        verify(userRepository, never()).existsByEmail("candidate@example.com");
    }

    @Test
    void testRegisterCandidate_CreatesUnverifiedUserAndToken() {
        RegisterCandidateRequest request = new RegisterCandidateRequest();
        request.setEmail("newcandidate@example.com");
        request.setPassword("LongSecurePassphrase123!");
        request.setFullName("Nguyen Van Candidate");
        request.setAge(24);
        request.setTargetIndustry("Technology");

        when(userRepository.existsByEmail(any())).thenReturn(false);
        when(passwordEncoder.encode(any())).thenReturn("hashed_password");
        when(userRepository.saveAndFlush(any())).thenAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(UUID.randomUUID());
            return u;
        });

        RegisterResponse response = authService.registerCandidate(request);

        assertNotNull(response);
        assertEquals("newcandidate@example.com", response.getEmail());
        assertFalse(response.isEmailVerified());
        assertNull(response.getDevVerificationToken(), "Non-development email providers must not expose verification tokens in HTTP responses");

        verify(userRepository, times(1)).saveAndFlush(any());
        verify(candidateProfileRepository, times(1)).save(any());
        verify(emailVerificationTokenRepository, times(1)).save(any());
        verify(emailService, times(1)).sendVerificationEmail(eq("newcandidate@example.com"), anyString());
    }

    @Test
    void testRegisterCandidate_DuplicateDoesNotMutateAccountOrSendAnotherToken() {
        RegisterCandidateRequest request = new RegisterCandidateRequest();
        request.setEmail("existing@example.com");
        request.setPassword("A secure passphrase with 123!");
        request.setFullName("Existing Candidate");
        request.setAge(24);
        request.setTargetIndustry("Technology");
        when(userRepository.existsByEmail("existing@example.com")).thenReturn(true);
        when(passwordEncoder.encode(anyString())).thenReturn("discarded-hash");

        RegisterResponse response = authService.registerCandidate(request);

        assertEquals(AuthService.REGISTRATION_ACKNOWLEDGEMENT, response.getMessage());
        verify(userRepository, never()).saveAndFlush(any(User.class));
        verify(candidateProfileRepository, never()).save(any(CandidateProfile.class));
        verify(emailVerificationTokenRepository, never()).save(any(EmailVerificationToken.class));
        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void testVerifyEmail_Success() {
        String tokenString = "valid-token-123";
        User unverifiedUser = User.builder()
                .email("unverified@example.com")
                .role(Role.CANDIDATE)
                .emailVerified(false)
                .build();
        unverifiedUser.setId(UUID.randomUUID());

        EmailVerificationToken token = EmailVerificationToken.builder()
                .user(unverifiedUser)
                .tokenHash(tokenString)
                .expiresAt(ZonedDateTime.now().plusHours(24))
                .usedAt(null)
                .build();

        when(emailVerificationTokenRepository.findByTokenHash(com.platform.recruitment.document.Documents.shaHex(tokenString))).thenReturn(Optional.of(token));

        String result = authService.verifyEmail(tokenString);

        assertNotNull(result);
        assertTrue(unverifiedUser.getEmailVerified());
        assertNotNull(token.getUsedAt());
        verify(userRepository, times(1)).save(unverifiedUser);
        verify(emailVerificationTokenRepository, times(1)).save(token);
    }

    @Test
    void testVerifyEmail_ExpiredToken_ThrowsException() {
        String tokenString = "expired-token-123";
        User unverifiedUser = User.builder().email("unverified@example.com").build();
        EmailVerificationToken token = EmailVerificationToken.builder()
                .user(unverifiedUser)
                .tokenHash(tokenString)
                .expiresAt(ZonedDateTime.now().minusHours(1))
                .usedAt(null)
                .build();

        when(emailVerificationTokenRepository.findByTokenHash(com.platform.recruitment.document.Documents.shaHex(tokenString))).thenReturn(Optional.of(token));

        CustomException ex = assertThrows(CustomException.class, () -> authService.verifyEmail(tokenString));
        assertEquals(ErrorCode.TOKEN_EXPIRED, ex.getErrorCode());
    }

    @Test
    void testVerifyEmail_ReusedToken_ThrowsException() {
        String tokenString = "reused-token-123";
        User unverifiedUser = User.builder().email("unverified@example.com").build();
        EmailVerificationToken token = EmailVerificationToken.builder()
                .user(unverifiedUser)
                .tokenHash(tokenString)
                .expiresAt(ZonedDateTime.now().plusHours(24))
                .usedAt(ZonedDateTime.now().minusHours(1))
                .build();

        when(emailVerificationTokenRepository.findByTokenHash(com.platform.recruitment.document.Documents.shaHex(tokenString))).thenReturn(Optional.of(token));

        CustomException ex = assertThrows(CustomException.class, () -> authService.verifyEmail(tokenString));
        assertEquals(ErrorCode.TOKEN_INVALID, ex.getErrorCode());
    }

    @Test
    void testVerifyEmail_InvalidToken_ThrowsException() {
        when(emailVerificationTokenRepository.findByTokenHash(com.platform.recruitment.document.Documents.shaHex("non-existent"))).thenReturn(Optional.empty());

        CustomException ex = assertThrows(CustomException.class, () -> authService.verifyEmail("non-existent"));
        assertEquals(ErrorCode.TOKEN_INVALID, ex.getErrorCode());
    }

    @Test
    void testLogin_UnverifiedEmail_ThrowsException() {
        candidateUser.setEmailVerified(false);
        LoginRequest request = new LoginRequest();
        request.setEmail("candidate@example.com");
        request.setPassword("Password123!");

        when(userRepository.findByEmail("candidate@example.com")).thenReturn(Optional.of(candidateUser));
        when(passwordEncoder.matches("Password123!", "hashed_password")).thenReturn(true);

        CustomException ex = assertThrows(CustomException.class, () -> authService.login(request));
        assertEquals(ErrorCode.EMAIL_NOT_VERIFIED, ex.getErrorCode());
    }

    @Test
    void testLogin_VerifiedEmail_Success() {
        candidateUser.setEmailVerified(true);
        LoginRequest request = new LoginRequest();
        request.setEmail("candidate@example.com");
        request.setPassword("Password123!");

        when(userRepository.findByEmail("candidate@example.com")).thenReturn(Optional.of(candidateUser));
        when(passwordEncoder.matches("Password123!", "hashed_password")).thenReturn(true);
        when(sessions.create(candidateUser)).thenReturn(JwtResponse.builder().email(candidateUser.getEmail()).accessToken("fake_access_token").build());

        JwtResponse response = authService.login(request);

        assertNotNull(response);
        assertEquals("candidate@example.com", response.getEmail());
        assertEquals("fake_access_token", response.getAccessToken());
    }

    @Test
    void testResendVerification_Success() {
        User unverifiedUser = User.builder()
                .email("unverified@example.com")
                .role(Role.CANDIDATE)
                .emailVerified(false)
                .build();
        unverifiedUser.setId(UUID.randomUUID());

        when(userRepository.findByEmail("unverified@example.com")).thenReturn(Optional.of(unverifiedUser));
        when(emailVerificationTokenRepository.findTopByUserIdOrderByCreatedAtDesc(unverifiedUser.getId())).thenReturn(Optional.empty());

        String message = authService.resendVerification("unverified@example.com");

        assertNotNull(message);
        verify(emailService, times(1)).sendVerificationEmail(eq("unverified@example.com"), anyString());
    }

    @Test
    void testResendVerification_CooldownUsesNeutralResponseWithoutResending() {
        User unverifiedUser = User.builder()
                .email("unverified@example.com")
                .role(Role.CANDIDATE)
                .emailVerified(false)
                .build();
        unverifiedUser.setId(UUID.randomUUID());

        EmailVerificationToken recentToken = EmailVerificationToken.builder()
                .user(unverifiedUser)
                .tokenHash("recent-token")
                .expiresAt(ZonedDateTime.now().plusHours(24))
                .build();
        recentToken.setCreatedAt(ZonedDateTime.now().minusSeconds(10)); // Sent 10 seconds ago

        when(userRepository.findByEmail("unverified@example.com")).thenReturn(Optional.of(unverifiedUser));
        when(emailVerificationTokenRepository.findTopByUserIdOrderByCreatedAtDesc(unverifiedUser.getId())).thenReturn(Optional.of(recentToken));

        assertEquals(AuthService.RESEND_ACKNOWLEDGEMENT,
                authService.resendVerification("unverified@example.com"));
        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void testResendVerification_AlreadyVerifiedUsesSameNeutralResponse() {
        User verified = User.builder().email("verified@example.com").role(Role.CANDIDATE).emailVerified(true).build();
        verified.setId(UUID.randomUUID());
        when(userRepository.findByEmail("verified@example.com")).thenReturn(Optional.of(verified));

        assertEquals(AuthService.RESEND_ACKNOWLEDGEMENT,
                authService.resendVerification("verified@example.com"));
        verify(emailVerificationTokenRepository, never()).findTopByUserIdOrderByCreatedAtDesc(any());
        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void testRegisterCandidate_WithMultiIndustry_PersistsAllIndustries() {
        RegisterCandidateRequest request = new RegisterCandidateRequest();
        request.setEmail("multi-ind@example.com");
        request.setPassword("SecurePass123!@#");
        request.setFullName("Multi Industry Candidate");
        request.setAge(24);
        request.setTargetIndustries(List.of("IND_TECH", "IND_DATA_AI", "IND_FINANCE"));

        when(userRepository.existsByEmail("multi-ind@example.com")).thenReturn(false);
        when(passwordEncoder.encode(anyString())).thenReturn("hashed-pwd");
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(UUID.randomUUID());
            return u;
        });
        when(candidateProfileRepository.save(any(CandidateProfile.class))).thenAnswer(inv -> {
            CandidateProfile cp = inv.getArgument(0);
            cp.setId(UUID.randomUUID());
            return cp;
        });
        when(emailVerificationTokenRepository.save(any(EmailVerificationToken.class))).thenAnswer(inv -> inv.getArgument(0));

        RegisterResponse response = authService.registerCandidate(request);

        assertNotNull(response);
        assertFalse(response.isEmailVerified());
        verify(candidateTargetIndustryRepository, times(3)).save(any(com.platform.recruitment.candidate.CandidateTargetIndustry.class));
    }
}
