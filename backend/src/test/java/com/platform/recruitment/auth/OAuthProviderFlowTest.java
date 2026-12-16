package com.platform.recruitment.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.document.Documents;
import com.platform.recruitment.user.*;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import java.net.http.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class OAuthProviderFlowTest {
    OAuthAccountRepository accounts=mock(OAuthAccountRepository.class);
    OAuthLoginStateRepository states=mock(OAuthLoginStateRepository.class);
    OAuthLoginTicketRepository tickets=mock(OAuthLoginTicketRepository.class);
    OAuthPendingRegistrationRepository pending=mock(OAuthPendingRegistrationRepository.class);
    UserRepository users=mock(UserRepository.class);
    OAuthService service=new OAuthService(accounts,states,tickets,pending,users,mock(CandidateProfileRepository.class),
            mock(AuthService.class),mock(PasswordEncoder.class),new ObjectMapper(),new OAuthStateConsumer(states));
    @BeforeEach @SuppressWarnings("unchecked") void provider() throws Exception {
        var row=new OAuthLoginState();row.setProvider("github");row.setCodeVerifier("verifier");row.setReturnTo("/recruiter");
        when(states.findById(Documents.shaHex("state"))).thenReturn(Optional.of(row));
        when(states.consume(anyString(),eq("github"),any())).thenReturn(1);
        ReflectionTestUtils.setField(service,"githubClientId","fixture-client");
        ReflectionTestUtils.setField(service,"githubClientSecret","fixture-secret");
        ReflectionTestUtils.setField(service,"backendBaseUrl","http://localhost:8080");
        var client=mock(HttpClient.class);
        when(client.send(any(HttpRequest.class),any(HttpResponse.BodyHandler.class))).thenAnswer(call -> {
            HttpRequest request=call.getArgument(0);
            var response=mock(HttpResponse.class);
            when(response.uri()).thenReturn(request.uri());
            when(response.statusCode()).thenReturn(200);
            when(response.headers()).thenReturn(HttpHeaders.of(Map.of(),(a,b)->true));
            when(response.body()).thenReturn(switch(request.uri().getPath()) {
                case "/login/oauth/access_token" -> "{\"access_token\":\"fixture-token\"}";
                case "/user" -> "{\"id\":123,\"login\":\"provider-login\",\"name\":\"Provider Name\"}";
                case "/user/emails" -> "[{\"email\":\"verified@example.invalid\",\"primary\":true,\"verified\":true}]";
                default -> throw new AssertionError("Unexpected provider request");
            });
            return response;
        });
        ReflectionTestUtils.setField(service,"http",client);
    }
    @Test void newIdentityPrefillsCompletionWithoutCreatingCandidateOrHrPrematurely() {
        var result=service.callback("github","state","code",null);
        assertTrue(result.completionRequired());assertEquals("/recruiter",result.returnTo());
        var captured=ArgumentCaptor.forClass(OAuthPendingRegistration.class);verify(pending).save(captured.capture());
        assertEquals("Provider Name",captured.getValue().getDisplayName());
        assertEquals("verified@example.invalid",captured.getValue().getProviderEmail());
        assertTrue(captured.getValue().isEmailVerified());
        verify(users,never()).save(any());verify(accounts,never()).save(any());verifyNoInteractions(tickets);
    }
    @Test void existingLinkedHrKeepsRoleAndSkipsRegistration() {
        var user=User.builder().role(Role.HR).emailVerified(true).build();
        user.setId(UUID.randomUUID());
        var account=new OAuthAccount();account.setUser(user);
        when(accounts.findByProviderAndProviderSubject("github","123")).thenReturn(Optional.of(account));
        var result=service.callback("github","state","code",null);
        assertFalse(result.completionRequired());assertEquals(Role.HR,user.getRole());
        verify(tickets).save(any());verifyNoInteractions(pending);verify(users,never()).save(any());
    }
    @Test void verifiedEmailSignsInExistingCandidateAndHrWithoutChangingProfileOrRole() {
        for (Role role : List.of(Role.CANDIDATE, Role.HR)) {
            var user=User.builder().role(role).emailVerified(true).build();user.setId(UUID.randomUUID());
            when(users.findByEmail("verified@example.invalid")).thenReturn(Optional.of(user));
            var result=service.callback("github","state","code",null);
            assertFalse(result.completionRequired());assertEquals(role,user.getRole());
            assertNotNull(result.ticket());
        }
        verify(accounts,times(2)).save(any());verify(tickets,times(2)).save(any());
        verify(users,never()).save(any());verifyNoInteractions(pending);
    }
    @Test void unverifiedAccountAdminAndDifferentLinkedIdentityCannotAutoLink() {
        var user=User.builder().role(Role.CANDIDATE).emailVerified(false).build();user.setId(UUID.randomUUID());
        when(users.findByEmail("verified@example.invalid")).thenReturn(Optional.of(user));
        assertEquals("account_conflict",assertThrows(OAuthFlowException.class,()->service.callback("github","state","code",null)).getReason());
        user.setEmailVerified(true);user.setRole(Role.ADMIN);
        assertEquals("account_conflict",assertThrows(OAuthFlowException.class,()->service.callback("github","state","code",null)).getReason());
        user.setRole(Role.HR);when(accounts.existsByProviderAndUserId("github",user.getId())).thenReturn(true);
        assertEquals("account_conflict",assertThrows(OAuthFlowException.class,()->service.callback("github","state","code",null)).getReason());
        verify(accounts,never()).save(any());verifyNoInteractions(pending,tickets);
    }

    @Test void explicitLinkRejectsAnotherIdentityForTheSameProvider() {
        var user = User.builder().role(Role.HR).emailVerified(true).build();
        user.setId(UUID.randomUUID());
        states.findById(Documents.shaHex("state")).orElseThrow().setLinkUser(user);
        when(accounts.existsByProviderAndUserId("github", user.getId())).thenReturn(true);

        var result = service.callback("github", "state", "code", null);

        assertTrue(result.linked());
        assertEquals("account_conflict", result.linkErrorReason());
        verify(accounts, never()).save(any());
        verifyNoInteractions(tickets, pending);
    }

    @Test @SuppressWarnings("unchecked")
    void tokenExchangeDistinguishesProviderRejectionsFromTransientErrors() throws Exception {
        HttpClient client = (HttpClient) ReflectionTestUtils.getField(service, "http");
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.uri()).thenReturn(java.net.URI.create("https://github.com/login/oauth/access_token"));
        when(response.headers()).thenReturn(HttpHeaders.of(Map.of(), (name, value) -> true));
        doReturn(response).when(client).send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class));

        when(response.statusCode()).thenReturn(400, 429, 200);
        when(response.body()).thenReturn("not JSON");
        assertEquals("provider_error", assertThrows(OAuthFlowException.class,
                () -> service.callback("github", "state", "code", null)).getReason());
        assertEquals("provider_unavailable", assertThrows(OAuthFlowException.class,
                () -> service.callback("github", "state", "code", null)).getReason());
        assertEquals("provider_error", assertThrows(OAuthFlowException.class,
                () -> service.callback("github", "state", "code", null)).getReason());
        verifyNoInteractions(accounts, tickets, pending);
    }
}
