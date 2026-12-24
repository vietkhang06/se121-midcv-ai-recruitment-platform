package com.platform.recruitment.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.common.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AuthEnumerationContractTest {
    private final AuthService service = mock(AuthService.class);
    private final AuthController controller = new AuthController(service);
    private final HttpServletRequest request = request();

    @Test void checkEmailDoesNotReturnAccountExistence() throws Exception {
        var response = controller.checkEmail(request);
        var json = new ObjectMapper().findAndRegisterModules().valueToTree(response.getBody());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertFalse(json.toString().contains("exists"));
        assertEquals(AuthService.REGISTRATION_ACKNOWLEDGEMENT, json.path("data").asText());
        verifyNoInteractions(service);
    }

    @Test void concurrentUniqueConstraintRaceGetsSamePublicRegistrationResponse() {
        var candidate = new RegisterCandidateRequest();
        candidate.setEmail("person@example.com");
        var duplicate = new DataIntegrityViolationException("duplicate",
                new org.hibernate.exception.ConstraintViolationException("duplicate",
                        new java.sql.SQLException("duplicate users_email_key", "23505"), "users_email_key"));
        when(service.registerCandidate(candidate)).thenThrow(duplicate);

        var duplicateResponse = controller.registerCandidate(candidate, request);
        var newCandidate = new RegisterCandidateRequest();
        newCandidate.setEmail(" Person@Example.com ");
        when(service.registerCandidate(newCandidate)).thenReturn(RegisterResponse.builder()
                .message("Registration successful").email("person@example.com")
                .emailVerified(true).devVerificationToken("secret").build());
        var newResponse = controller.registerCandidate(newCandidate, request);

        assertEquals(HttpStatus.CREATED, duplicateResponse.getStatusCode());
        assertEquals(HttpStatus.CREATED, newResponse.getStatusCode());
        assertEquals(duplicateResponse.getBody().isSuccess(), newResponse.getBody().isSuccess());
        assertEquals(duplicateResponse.getBody().getMessage(), newResponse.getBody().getMessage());
        assertEquals(duplicateResponse.getBody().getData(), newResponse.getBody().getData());
        ApiResponse<?> body = duplicateResponse.getBody();
        assertEquals(AuthService.REGISTRATION_ACKNOWLEDGEMENT, body.getMessage());
        assertEquals(AuthService.REGISTRATION_ACKNOWLEDGEMENT, ((RegisterResponse) body.getData()).getMessage());
        assertNull(((RegisterResponse) body.getData()).getDevVerificationToken());
        verify(service).registerCandidate(candidate);
        verify(service).registerCandidate(newCandidate);
    }

    @Test void unrelatedPersistenceFailureIsNotConvertedToRegistrationSuccess() {
        var candidate = new RegisterCandidateRequest();
        candidate.setEmail("person@example.com");
        when(service.registerCandidate(candidate)).thenThrow(new DataIntegrityViolationException("company constraint"));
        assertThrows(DataIntegrityViolationException.class, () -> controller.registerCandidate(candidate, request));
    }

    private static HttpServletRequest request() {
        HttpServletRequest request = mock(HttpServletRequest.class);
        when(request.getRemoteAddr()).thenReturn("127.0.0.1");
        return request;
    }
}
