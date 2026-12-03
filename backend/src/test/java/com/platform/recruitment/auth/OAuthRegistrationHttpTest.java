package com.platform.recruitment.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.document.Documents;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MIDCV_OAUTH_HTTP", matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "app.worker-enabled=false", "app.email-mode=MOCK", "spring.jpa.open-in-view=false",
    "app.oauth.github.client-id=fixture-client", "app.oauth.github.client-secret=fixture-secret"})
class OAuthRegistrationHttpTest {
    @DynamicPropertySource static void isolated(DynamicPropertyRegistry registry) {
        String url=System.getenv("DATABASE_URL");
        if(url==null || !url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/midcv_oauth_[0-9a-f]+"))
            throw new IllegalStateException("Fresh disposable OAuth database required");
    }
    @Autowired TestRestTemplate http;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired OAuthPendingRegistrationRepository pending;
    @Autowired OAuthService service;

    String ticket(boolean verified) {
        String ticket=UUID.randomUUID().toString();
        OAuthPendingRegistration p=new OAuthPendingRegistration();
        p.setTicketHash(Documents.shaHex(ticket));p.setProvider("github");p.setProviderSubject(UUID.randomUUID().toString());
        p.setProviderLogin("fixture-user");p.setDisplayName("Provider Fixture Name");
        p.setProviderEmail(verified ? "oauth-"+UUID.randomUUID()+"@example.invalid" : null);
        p.setEmailVerified(verified);p.setExpiresAt(Instant.now().plusSeconds(600));pending.saveAndFlush(p);
        return ticket;
    }
    ResponseEntity<String> post(String path,Object body) {
        return http.postForEntity("/api/v1/auth/oauth/"+path,body,String.class);
    }
    JsonNode data(ResponseEntity<String> r) throws Exception {return json.readTree(r.getBody()).path("data");}
    Map<String,Object> request(String ticket,String role) {
        return new HashMap<>(Map.of("ticket",ticket,"email","typed-"+UUID.randomUUID()+"@example.invalid", "fullName","Confirmed Name", "role",role,"companyName","Fixture Company"));
    }
    @Test void verifiedCandidateAndHrKeepTrustedEmailAndReceiveTheirOwnRole() throws Exception {
        for(String role:List.of("CANDIDATE","HR")) {
            String ticket=ticket(true);
            var profile=post("registration-profile",Map.of("ticket",ticket));
            assertEquals(200,profile.getStatusCode().value());
            String trustedEmail=data(profile).path("email").asText();
            assertEquals("Provider Fixture Name",data(profile).path("fullName").asText());
            var body=request(ticket,role);
            var complete=post("complete",body);
            assertEquals(200,complete.getStatusCode().value(),complete.getBody());
            assertEquals("READY",data(complete).path("status").asText());
            assertEquals(trustedEmail,data(complete).path("email").asText());
            var login=post("exchange",Map.of("ticket",data(complete).path("ticket").asText()));
            assertEquals(200,login.getStatusCode().value());
            assertEquals(role,data(login).path("role").asText());
            assertEquals(trustedEmail,data(login).path("email").asText());
            UUID user=UUID.fromString(data(login).path("userId").asText());
            assertEquals(1,db.queryForObject("SELECT count(*) FROM user_oauth_accounts WHERE user_id=?",Integer.class,user));
            String table=role.equals("HR")?"recruiter_profiles":"candidate_profiles";
            assertEquals("Confirmed Name",db.queryForObject("SELECT full_name FROM "+table+" WHERE user_id=?",String.class,user));
            if(role.equals("HR")) assertEquals("PENDING",db.queryForObject("SELECT c.verification_status FROM companies c JOIN recruiter_profiles r ON r.company_id=c.id WHERE r.user_id=?",String.class,user));
            assertEquals(400,post("complete",body).getStatusCode().value());
            assertEquals(400,post("exchange",Map.of("ticket",data(complete).path("ticket").asText())).getStatusCode().value());
            System.out.println("OAUTH_HTTP role="+role+" user="+user+" verified-email pinned; profile persisted; single-use tickets enforced");
        }
    }

    @Test void googleAndGithubPendingProfilesCanCompleteRegistration() throws Exception {
        for(String provider:List.of("google","github")) {
            String ticket=ticket(true);
            db.update("UPDATE oauth_pending_registrations SET provider=? WHERE ticket_hash=?",provider,Documents.shaHex(ticket));
            var profile=post("registration-profile",Map.of("ticket",ticket));
            assertEquals(200,profile.getStatusCode().value());
            assertEquals(provider,data(profile).path("provider").asText());
            var result=post("complete",request(ticket,"CANDIDATE"));
            assertEquals(200,result.getStatusCode().value(),result.getBody());
            var login=post("exchange",Map.of("ticket",data(result).path("ticket").asText()));
            assertEquals(200,login.getStatusCode().value());
            UUID user=UUID.fromString(data(login).path("userId").asText());
            assertEquals(provider,db.queryForObject("SELECT provider FROM user_oauth_accounts WHERE user_id=?",String.class,user));
        }
    }
    @Test void rejectsAdminMissingCompanyExpiredTicketAndEmailCollision() throws Exception {
        String ticket=ticket(true);
        assertEquals(400,post("complete",request(ticket,"ADMIN")).getStatusCode().value());
        var missing=request(ticket,"HR");missing.put("companyName","");
        assertEquals(400,post("complete",missing).getStatusCode().value());
        db.update("UPDATE oauth_pending_registrations SET expires_at=now()-interval '1 minute' WHERE ticket_hash=?",Documents.shaHex(ticket));
        assertEquals(400,post("registration-profile",Map.of("ticket",ticket)).getStatusCode().value());
        assertEquals(400,post("complete",request(ticket,"CANDIDATE")).getStatusCode().value());
        String first=ticket(true),second=ticket(true);
        String email=data(post("registration-profile",Map.of("ticket",first))).path("email").asText();
        assertEquals(200,post("complete",request(first,"CANDIDATE")).getStatusCode().value());
        db.update("UPDATE oauth_pending_registrations SET provider_email=? WHERE ticket_hash=?",email,Documents.shaHex(second));
        assertEquals(400,post("complete",request(second,"HR")).getStatusCode().value());
        assertEquals("CANDIDATE",db.queryForObject("SELECT role FROM users WHERE email=?",String.class,email));
    }
    @Test void missingProviderEmailRequiresVerificationBeforeLogin() throws Exception {
        String ticket=ticket(false);
        var body=request(ticket,"HR");
        var result=post("complete",body);
        assertEquals(200,result.getStatusCode().value(),result.getBody());
        assertEquals("EMAIL_VERIFICATION_REQUIRED",data(result).path("status").asText());
        assertFalse(data(result).has("ticket"));
        assertEquals(false,db.queryForObject("SELECT email_verified FROM users WHERE email=?",Boolean.class,body.get("email")));
        assertEquals("HR",db.queryForObject("SELECT role FROM users WHERE email=?",String.class,body.get("email")));
    }

}
