package com.platform.recruitment;

import com.fasterxml.jackson.databind.*;
import com.platform.recruitment.auth.*;
import com.platform.recruitment.candidate.*;
import com.platform.recruitment.company.*;
import com.platform.recruitment.cv.*;
import com.platform.recruitment.document.Documents;
import com.platform.recruitment.email.EmailService;
import com.platform.recruitment.job.*;
import com.platform.recruitment.application.*;
import com.platform.recruitment.matching.*;
import com.platform.recruitment.user.*;
import com.platform.recruitment.admin.model.ReportStatus;
import com.platform.recruitment.admin.model.ReportTargetType;
import com.platform.recruitment.admin.model.SystemReport;
import com.platform.recruitment.admin.repository.SystemReportRepository;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.*;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.*;
import org.springframework.util.LinkedMultiValueMap;
import java.nio.file.*;
import java.util.*;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.*;

/** Real HTTP + PostgreSQL + filesystem. Local MOCK mail is explicit; not SMTP/provider acceptance. */
@EnabledIfEnvironmentVariable(named="MIDCV_TASK_HTTP",matches="true")
@org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
    "app.worker-enabled=false","spring.jpa.open-in-view=false","app.email-mode=MOCK",
    "jwt.secret=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "jwt.expiration-ms=60000","jwt.refresh-expiration-ms=120000"})
class TaskHttpAcceptanceTest {
    static Path storage;
    @DynamicPropertySource static void isolated(DynamicPropertyRegistry properties) throws Exception {
        String url=System.getenv("DATABASE_URL");
        if(url==null || !url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/midcv_task_[0-9a-f]+"))
            throw new IllegalStateException("Use Test-MidcvTaskHttp.ps1: only a new local midcv_task_<hex> database is allowed.");
        storage=Files.createTempDirectory("midcv-task-uploads-");
        properties.add("app.upload-dir",()->storage.toString()); properties.add("app.file-storage-path",()->storage.toString());
    }
    @Autowired TestRestTemplate http; @Autowired ObjectMapper json; @Autowired JdbcTemplate db;
    @Autowired UserRepository users; @Autowired CandidateProfileRepository candidates; @Autowired PasswordEncoder passwords;
    @Autowired EmailService email; @Autowired CompanyRepository companies; @Autowired RecruiterProfileRepository recruiters;
    @Autowired JobRepository jobs; @Autowired CVRepository cvs; @Autowired CVVersionRepository versions;
    @Autowired ApplicationRepository applications; @Autowired MatchResultRepository results;
    @Autowired SystemReportRepository reports;
    @Autowired Documents documents;
    User user; CandidateProfile candidate;
    final String password="Task-Fixture#2026";
    @BeforeEach void fixture() {
        // Read 401 responses without HttpURLConnection attempting an authentication replay.
        http.getRestTemplate().setRequestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory());
        user=users.saveAndFlush(User.builder().email("task-"+UUID.randomUUID()+"@example.invalid").passwordHash(passwords.encode(password)).role(Role.CANDIDATE).emailVerified(true).build());
        candidate=candidates.saveAndFlush(CandidateProfile.builder().user(user).fullName("Task acceptance fixture").build());
    }
    ResponseEntity<String> call(HttpMethod method,String path,Object body,String token) throws Exception {
        HttpHeaders headers=new HttpHeaders(); headers.setContentType(MediaType.APPLICATION_JSON); if(token!=null) headers.setBearerAuth(token);
        ResponseEntity<String> response=http.exchange(path,method,new HttpEntity<>(body==null?null:json.writeValueAsString(body),headers),String.class);
        System.out.println("HTTP_ACCEPTANCE "+method+" "+path+" status="+response.getStatusCode().value()+" requestId="+response.getHeaders().getFirst("X-Request-ID"));
        return response;
    }
    JsonNode data(ResponseEntity<String> response) throws Exception { return json.readTree(response.getBody()).path("data"); }
    JsonNode login(User actor) throws Exception {
        var response=call(HttpMethod.POST,"/api/v1/auth/login",Map.of("email",actor.getEmail(),"password",password),null);
        assertEquals(200,response.getStatusCode().value());return data(response);
    }
    String access() throws Exception { return login(user).path("accessToken").asText(); }
    @Test void accountWorkspacePersistsThroughRealHttpAndEnforcesOwnership() throws Exception {
        String token=access();
        var account=call(HttpMethod.GET,"/api/v1/inbox/account",null,token);
        assertEquals(200,account.getStatusCode().value());
        assertEquals(user.getEmail(),data(account).path("email").asText());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/inbox/account",null,null).getStatusCode().value());

        var preferences=Map.of(
            "application_alerts",true,"message_alerts",false,"profile_alerts",true,
            "job_alerts",true,"email_alerts",false,"job_keyword","Java",
            "job_location","Ho Chi Minh City");
        assertEquals(200,call(HttpMethod.PUT,"/api/v1/inbox/preferences",preferences,token).getStatusCode().value());
        var loadedPreferences=data(call(HttpMethod.GET,"/api/v1/inbox/preferences",null,token));
        assertEquals("Java",loadedPreferences.path("job_keyword").asText());
        assertTrue(loadedPreferences.path("job_alerts").asBoolean());

        var created=call(HttpMethod.POST,"/api/v1/inbox/letters",Map.of("title","Backend Engineer","body","A persisted cover letter body."),token);
        assertEquals(200,created.getStatusCode().value());
        String letterId=data(created).path("id").asText(); assertFalse(letterId.isBlank());
        assertTrue(data(call(HttpMethod.GET,"/api/v1/inbox/letters",null,token)).toString().contains("persisted cover letter"));

        User other=users.saveAndFlush(User.builder().email("other-"+UUID.randomUUID()+"@example.invalid").passwordHash(passwords.encode(password)).role(Role.CANDIDATE).emailVerified(true).build());
        candidates.saveAndFlush(CandidateProfile.builder().user(other).fullName("Other candidate").build());
        String otherToken=login(other).path("accessToken").asText();
        assertEquals(404,call(HttpMethod.PUT,"/api/v1/inbox/letters/"+letterId,Map.of("title","Stolen","body","Must not update"),otherToken).getStatusCode().value());
        assertEquals(200,call(HttpMethod.DELETE,"/api/v1/inbox/letters/"+letterId,null,token).getStatusCode().value());

        assertFalse(data(call(HttpMethod.GET,"/api/v1/inbox/upgrade-request",null,token)).path("requested").asBoolean());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/inbox/upgrade-request",null,token).getStatusCode().value());
        assertTrue(data(call(HttpMethod.GET,"/api/v1/inbox/upgrade-request",null,token)).path("requested").asBoolean());
        assertEquals("STANDARD",data(call(HttpMethod.GET,"/api/v1/inbox/account",null,token)).path("account_plan").asText());
    }
    @Test void tokenSeparationRotationReplayRevocationAndSessionPrivacy() throws Exception {
        JsonNode first=login(user); String access=first.path("accessToken").asText(); String refresh=first.path("refreshToken").asText();
        assertEquals(401,call(HttpMethod.GET,"/api/v1/candidate/profile",null,refresh).getStatusCode().value());
        assertEquals(401,call(HttpMethod.POST,"/api/v1/auth/refresh",Map.of("refreshToken",access),null).getStatusCode().value());
        var listed=call(HttpMethod.GET,"/api/v1/auth/sessions",null,access);
        assertEquals(200,listed.getStatusCode().value()); assertFalse(listed.getBody().contains(refresh)); assertFalse(listed.getBody().contains("refresh_hash"));
        var rotated=call(HttpMethod.POST,"/api/v1/auth/refresh",Map.of("refreshToken",refresh),null);assertEquals(200,rotated.getStatusCode().value());
        String replacement=data(rotated).path("refreshToken").asText();assertNotEquals(refresh,replacement);
        assertEquals(401,call(HttpMethod.POST,"/api/v1/auth/refresh",Map.of("refreshToken",refresh),null).getStatusCode().value());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/candidate/profile",null,data(rotated).path("accessToken").asText()).getStatusCode().value());
        assertEquals(401,call(HttpMethod.POST,"/api/v1/auth/refresh",Map.of("refreshToken",replacement),null).getStatusCode().value());
    }
    @Test void expiryAndLogoutAreEnforcedByRealHttpFilter() throws Exception {
        JsonNode auth=login(user);String access=auth.path("accessToken").asText();
        var tokenProvider=new JwtTokenProvider("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",-1000,-1000);
        String expired=tokenProvider.generateAccessToken(user.getId(),user.getEmail(),user.getRole());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/candidate/profile",null,expired).getStatusCode().value());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/auth/sessions",null,null).getStatusCode().value());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/auth/logout",null,access).getStatusCode().value());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/candidate/profile",null,access).getStatusCode().value());
    }
    @Test void passwordResetIsSingleUseAndInvalidatesAllSessions() throws Exception {
        String before=access();
        assertEquals(200,call(HttpMethod.POST,"/api/v1/auth/forgot-password",Map.of("email",user.getEmail()),null).getStatusCode().value());
        String token=email.getLastSentTokenForDev("reset:"+user.getEmail());assertNotNull(token,"MOCK local mail callback must run after commit");
        assertEquals(Documents.shaHex(token),db.queryForObject("SELECT token_hash FROM password_reset_tokens WHERE user_id=? AND used_at IS NULL",String.class,user.getId()));
        String replacement="Replacement#Task2026";
        assertEquals(200,call(HttpMethod.POST,"/api/v1/auth/reset-password",Map.of("token",token,"password",replacement),null).getStatusCode().value());
        assertEquals(400,call(HttpMethod.POST,"/api/v1/auth/reset-password",Map.of("token",token,"password",replacement),null).getStatusCode().value());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/candidate/profile",null,before).getStatusCode().value());
        assertEquals(401,call(HttpMethod.POST,"/api/v1/auth/login",Map.of("email",user.getEmail(),"password",password),null).getStatusCode().value());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/auth/login",Map.of("email",user.getEmail(),"password",replacement),null).getStatusCode().value());
    }
    ResponseEntity<String> upload(String token,byte[] bytes) {
        var form=new LinkedMultiValueMap<String,Object>(); form.add("file",new ByteArrayResource(bytes){@Override public String getFilename(){return "fixture.pdf";}}); form.add("title","HTTP acceptance CV");
        HttpHeaders headers=new HttpHeaders();headers.setContentType(MediaType.MULTIPART_FORM_DATA);headers.setBearerAuth(token);
        var response=http.postForEntity("/api/v1/candidate/cvs/upload",new HttpEntity<>(form,headers),String.class);
        System.out.println("HTTP_ACCEPTANCE POST /candidate/cvs/upload status="+response.getStatusCode().value()+" requestId="+response.getHeaders().getFirst("X-Request-ID"));return response;
    }
    long fileCount() throws Exception {try(var files=Files.list(storage)){return files.count();}}
    @Test void uploadCreatesMatchingFileAndDbRowsAndRejectsSpoofedInput() throws Exception {
        byte[] bytes=Files.readAllBytes(Path.of("../test-fixtures/synthetic/01_single_column_tech_cv.pdf"));String token=access();
        var response=upload(token,bytes);assertEquals(202,response.getStatusCode().value());assertNotNull(response.getHeaders().getFirst("X-Request-ID"));
        Map<String,Object> row=db.queryForMap("SELECT v.storage_key,v.source_sha FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE d.owner_id=?",user.getId());
        assertEquals(Documents.shaHex(bytes),row.get("source_sha"));assertArrayEquals(bytes,Files.readAllBytes(storage.resolve((String)row.get("storage_key"))));
        long before=fileCount();assertEquals(400,upload(token,"fake PDF".getBytes()).getStatusCode().value());assertEquals(before,fileCount());
    }
    @Test void dbFailureAfterFileWriteRollsBackFileDocumentJobAndCv() throws Exception {
        String token=access();long files=fileCount();String constraint="ac_task_"+UUID.randomUUID().toString().replace("-","");
        db.execute("ALTER TABLE cvs ADD CONSTRAINT "+constraint+" CHECK(candidate_id <> '"+candidate.getId()+"'::uuid)");
        try {
            var response=upload(token,Files.readAllBytes(Path.of("../test-fixtures/synthetic/01_single_column_tech_cv.pdf")));assertTrue(response.getStatusCode().isError());
            assertEquals(files,fileCount());assertEquals(0L,db.queryForObject("SELECT count(*) FROM documents WHERE owner_id=?",Long.class,user.getId()));
            assertEquals(0L,db.queryForObject("SELECT count(*) FROM processing_jobs WHERE owner_id=?",Long.class,user.getId()));
            assertEquals(0L,db.queryForObject("SELECT count(*) FROM cvs WHERE candidate_id=?",Long.class,candidate.getId()));
        } finally { db.execute("ALTER TABLE cvs DROP CONSTRAINT "+constraint); }
    }
    @Test void unavailableStorageReturnsTraceableErrorWithoutPartialDbRows() throws Exception {
        String token=access();Path backup=storage.resolveSibling(storage.getFileName()+"-backup");Files.move(storage,backup);Files.writeString(storage,"storage deliberately unavailable");
        try {
            var response=upload(token,Files.readAllBytes(Path.of("../test-fixtures/synthetic/01_single_column_tech_cv.pdf")));assertEquals(500,response.getStatusCode().value());
            assertTrue(response.getBody().contains("FILE_STORAGE_FAILED"));assertNotNull(response.getHeaders().getFirst("X-Request-ID"));
            assertEquals(0L,db.queryForObject("SELECT count(*) FROM documents WHERE owner_id=?",Long.class,user.getId()));
        } finally {Files.delete(storage);Files.move(backup,storage);}
    }
    @Test void rankingInspectionAndCompanySuspensionReadWorkWithoutOsiv() throws Exception {
        User hr=users.saveAndFlush(User.builder().email("hr-"+UUID.randomUUID()+"@example.invalid").passwordHash(passwords.encode(password)).role(Role.HR).emailVerified(true).build());
        Company company=companies.saveAndFlush(Company.builder().name("Fixture company").verificationStatus(CompanyVerification.VERIFIED).build());
        recruiters.saveAndFlush(RecruiterProfile.builder().user(hr).company(company).fullName("Fixture recruiter").build());
        Job job=jobs.saveAndFlush(Job.builder().company(company).title("Fixture job").industry("Technology").seniority("Junior").description("Java developer fixture").status(JobStatus.PUBLISHED).build());
        CV cv=cvs.saveAndFlush(CV.builder().candidate(candidate).title("Fixture CV").creationPath(CVCreationPath.BUILDER).status("CONFIRMED").build());
        CVVersion version=versions.saveAndFlush(CVVersion.builder().cv(cv).title("Fixture v1").versionNumber(1).status("CONFIRMED").structuredJsonContent("{\"skills\":[\"Java\"],\"summary\":\"Java developer\"}").build());
        Application application=applications.saveAndFlush(Application.builder().candidate(candidate).job(job).appliedCv(cv).appliedCvVersion(version).build());
        results.saveAndFlush(MatchResult.builder().application(application).coreScore(new BigDecimal("60")).overallScore(new BigDecimal("60")).status("COMPLETED").build());
        String token=login(hr).path("accessToken").asText();
        assertEquals(200,call(HttpMethod.GET,"/api/v1/jobs/"+job.getId(),null,null).getStatusCode().value());
        assertEquals(200,call(HttpMethod.GET,"/api/v1/matching/jobs/"+job.getId()+"/rankings",null,token).getStatusCode().value());
        assertEquals(200,call(HttpMethod.GET,"/api/v1/matching/applications/"+application.getId()+"/inspection",null,token).getStatusCode().value());
        assertEquals(200,call(HttpMethod.GET,"/api/v1/suspensions/my-active",null,token).getStatusCode().value());
    }

    User actor(Role role) {
        return users.saveAndFlush(User.builder().email("business-"+UUID.randomUUID()+"@example.invalid")
                .passwordHash(passwords.encode(password)).role(role).emailVerified(true).build());
    }
    record Hiring(User hr, Company company, Job job, CV cv, CVVersion version) {}
    Hiring hiring(String versionStatus) {
        User hr=actor(Role.HR);
        Company company=companies.saveAndFlush(Company.builder().name("Acceptance "+UUID.randomUUID())
                .verificationStatus(CompanyVerification.VERIFIED).operationalStatus(CompanyOperationalStatus.ACTIVE).build());
        recruiters.saveAndFlush(RecruiterProfile.builder().user(hr).company(company).fullName("HR fixture").build());
        Job job=jobs.saveAndFlush(Job.builder().company(company).title("Java "+UUID.randomUUID()).industry("TECHNOLOGY")
                .seniority("JUNIOR").description("Java backend Spring Boot").status(JobStatus.PUBLISHED).location("Hồ Chí Minh").build());
        CV cv=cvs.saveAndFlush(CV.builder().candidate(candidate).title("Business CV").status(versionStatus).creationPath(CVCreationPath.BUILDER).build());
        CVVersion version=versions.saveAndFlush(CVVersion.builder().cv(cv).versionNumber(1).title("CV v1").status(versionStatus)
                .rawTextContent("Java backend").structuredJsonContent("{\"summary\":\"Java Spring Boot backend\",\"skills\":[{\"name\":\"Java\"}]}").build());
        return new Hiring(hr,company,job,cv,version);
    }
    @Test void recruiterCvPageRequestsCanRecordViewsAndReturnSubmittedImages() throws Exception {
        Hiring h = hiring("CONFIRMED");
        var applied = call(HttpMethod.POST, "/api/v1/candidate/applications",
                Map.of("jobId", h.job().getId(), "cvId", h.cv().getId()), access());
        assertEquals(201, applied.getStatusCode().value());
        UUID applicationId = UUID.fromString(data(applied).path("id").asText());
        String path = "/api/v1/recruiter/applications/" + applicationId + "/cv-pages";
        String hrToken = login(h.hr()).path("accessToken").asText();

        var empty = call(HttpMethod.GET, path, null, hrToken);
        assertEquals(200, empty.getStatusCode().value(), empty.getBody());
        assertTrue(data(empty).isArray());
        assertEquals(0, data(empty).size());

        try (var image = new java.io.ByteArrayOutputStream()) {
            javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(1, 1,
                    java.awt.image.BufferedImage.TYPE_INT_RGB), "png", image);
            byte[] bytes = image.toByteArray();
            var document = documents.uploadSourceImage(user.getId(), "CV image",
                    new org.springframework.mock.web.MockMultipartFile("file", "page.png", "image/png", bytes));
            UUID set = UUID.randomUUID();
            UUID page = UUID.randomUUID();
            db.update("INSERT INTO cv_source_page_sets(id,owner_id,title,status) VALUES(?,?,?,'UPLOADED')",
                    set, user.getId(), "CV image");
            db.update("INSERT INTO cv_source_pages(id,set_id,document_id,document_version_id,page_order,status) "
                            + "VALUES(?,?,?,?,1,'READY')",
                    page, set, document.documentId(), document.versionId());
            db.update("INSERT INTO application_cv_snapshot_pages(application_id,source_page_id,source_document_version_id,"
                            + "page_order,filename_snapshot,media_type_snapshot,size_bytes_snapshot,sha256_snapshot,extracted_text_snapshot) "
                            + "VALUES(?,?,?,1,?,?,?,?,?)",
                    applicationId, page, document.versionId(), "page.png", "image/png", (long) bytes.length,
                    Documents.shaHex(bytes), "Java backend");

            var pages = call(HttpMethod.GET, path, null, hrToken);
            assertEquals(200, pages.getStatusCode().value(), pages.getBody());
            assertEquals(1, data(pages).size());
            assertEquals(1, data(pages).get(0).path("page_order").asInt());
            assertEquals("page.png", data(pages).get(0).path("filename").asText());

            var headers = new HttpHeaders();
            headers.setBearerAuth(hrToken);
            var downloaded = http.exchange(path + "/1", HttpMethod.GET, new HttpEntity<>(headers), byte[].class);
            assertEquals(200, downloaded.getStatusCode().value());
            assertEquals(MediaType.IMAGE_PNG, downloaded.getHeaders().getContentType());
            assertArrayEquals(bytes, downloaded.getBody());
        }
        assertEquals(404, call(HttpMethod.GET, path + "/2", null, hrToken).getStatusCode().value());
        assertEquals(1, db.queryForObject("SELECT count(*) FROM company_cv_views WHERE company_id=? AND application_id=?",
                Integer.class, h.company().getId(), applicationId));
    }

    @Test void accountAvatarsRespectOwnershipAndApplicationAccess() throws Exception {
        String endpoint = "/api/v1/account/avatar";
        byte[] png = Files.readAllBytes(Path.of("../test-fixtures/synthetic/04_cv_image.png"));
        String candidateToken = access();
        var uploaded = uploadAvatar(endpoint, candidateToken, png);
        assertEquals(200, uploaded.getStatusCode().value(), uploaded.getBody());
        String avatarId = data(uploaded).path("avatarId").asText();
        assertFalse(avatarId.isBlank());
        assertEquals(avatarId, data(call(HttpMethod.GET, endpoint, null, candidateToken)).path("avatarId").asText());
        assertEquals(401, call(HttpMethod.GET, endpoint + "/" + avatarId, null, null).getStatusCode().value());

        Hiring hiring = hiring("CONFIRMED");
        String hrToken = login(hiring.hr()).path("accessToken").asText();
        assertEquals(404, call(HttpMethod.GET, endpoint + "/" + avatarId, null, hrToken).getStatusCode().value());
        var application = call(HttpMethod.POST, "/api/v1/candidate/applications",
                Map.of("jobId", hiring.job().getId(), "cvId", hiring.cv().getId()), candidateToken);
        assertEquals(201, application.getStatusCode().value(), application.getBody());
        String applicationId = data(application).path("id").asText();
        var hrApplication = call(HttpMethod.GET, "/api/v1/recruiter/applications/" + applicationId, null, hrToken);
        assertEquals(200, hrApplication.getStatusCode().value(), hrApplication.getBody());
        assertEquals(avatarId, data(hrApplication).path("candidateAvatarId").asText());

        var headers = new HttpHeaders();
        headers.setBearerAuth(hrToken);
        var photo = http.exchange(endpoint + "/" + avatarId, HttpMethod.GET, new HttpEntity<>(headers), byte[].class);
        assertEquals(200, photo.getStatusCode().value());
        assertEquals(MediaType.IMAGE_JPEG, photo.getHeaders().getContentType());
        assertTrue(photo.getHeaders().getCacheControl().contains("no-store"));

        var hrUpload = uploadAvatar(endpoint, hrToken, png);
        assertEquals(200, hrUpload.getStatusCode().value(), hrUpload.getBody());
        String hrAvatar = data(hrUpload).path("avatarId").asText();
        var thread = call(HttpMethod.POST, "/api/v1/inbox/conversations", Map.of("applicationId", applicationId), hrToken);
        assertEquals(200, thread.getStatusCode().value(), thread.getBody());
        var detail = call(HttpMethod.GET, "/api/v1/inbox/conversations/" + data(thread).path("id").asText(), null, candidateToken);
        assertEquals(hrAvatar, data(detail).path("peer_avatar_id").asText(), detail.getBody());

        assertEquals(400, uploadAvatar(endpoint, candidateToken, new byte[]{1, 2, 3, 4}).getStatusCode().value());
        assertEquals(avatarId, data(call(HttpMethod.GET, endpoint, null, candidateToken)).path("avatarId").asText());
        var replacement = uploadAvatar(endpoint, candidateToken, png);
        assertEquals(200, replacement.getStatusCode().value(), replacement.getBody());
        String replacementId = data(replacement).path("avatarId").asText();
        assertNotEquals(avatarId, replacementId);
        assertEquals(404, call(HttpMethod.GET, endpoint + "/" + avatarId, null, hrToken).getStatusCode().value());
        assertEquals(200, call(HttpMethod.DELETE, endpoint, null, candidateToken).getStatusCode().value());
        assertEquals(404, call(HttpMethod.GET, endpoint + "/" + replacementId, null, hrToken).getStatusCode().value());
    }

    private ResponseEntity<String> uploadAvatar(String endpoint, String token, byte[] content) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        var parts = new LinkedMultiValueMap<String, Object>();
        parts.add("file", new ByteArrayResource(content) {
            @Override public String getFilename() { return "avatar.png"; }
        });
        return http.exchange(endpoint, HttpMethod.PUT, new HttpEntity<>(parts, headers), String.class);
    }

    @Test void recruiterOriginalCvUsesSubmittedVersionAndCompanyAccess() throws Exception {
        Hiring hiring = hiring("CONFIRMED");
        byte[] submitted = Files.readAllBytes(Path.of("../test-fixtures/synthetic/01_single_column_tech_cv.pdf"));
        byte[] newer = Files.readAllBytes(Path.of("../test-fixtures/synthetic/02_two_column_cv.pdf"));
        db.update("INSERT INTO documents(id,owner_id,kind,title) VALUES(?,?,'CV',?)",
                hiring.cv().getId(), user.getId(), "Business CV");
        storeOriginalCv(hiring.cv().getId(), hiring.version().getId(), 1, "cv-nop.pdf", submitted);

        var applied = call(HttpMethod.POST, "/api/v1/candidate/applications",
                Map.of("jobId", hiring.job().getId(), "cvId", hiring.cv().getId()), access());
        assertEquals(201, applied.getStatusCode().value(), applied.getBody());
        String path = "/api/v1/recruiter/applications/" + data(applied).path("id").asText() + "/cv-original";
        storeOriginalCv(hiring.cv().getId(), UUID.randomUUID(), 2, "cv-moi.pdf", newer);

        var headers = new HttpHeaders();
        headers.setBearerAuth(login(hiring.hr()).path("accessToken").asText());
        var downloaded = http.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), byte[].class);
        assertEquals(200, downloaded.getStatusCode().value());
        assertEquals(MediaType.APPLICATION_PDF, downloaded.getHeaders().getContentType());
        assertEquals("cv-nop.pdf", downloaded.getHeaders().getContentDisposition().getFilename());
        assertTrue(downloaded.getHeaders().getCacheControl().contains("no-store"));
        assertArrayEquals(submitted, downloaded.getBody());

        Hiring otherCompany = hiring("CONFIRMED");
        var denied = call(HttpMethod.GET, path, null, login(otherCompany.hr()).path("accessToken").asText());
        assertEquals(403, denied.getStatusCode().value(), denied.getBody());
    }

    private void storeOriginalCv(UUID cvId, UUID versionId, int number, String filename, byte[] bytes) throws Exception {
        String key = versionId + ".pdf";
        Files.write(storage.resolve(key), bytes);
        db.update("INSERT INTO document_versions(id,document_id,version_no,filename,storage_key,media_type,size_bytes,source_sha) "
                        + "VALUES(?,?,?,?,?,'application/pdf',?,?)",
                versionId, cvId, number, filename, key, (long) bytes.length, Documents.shaHex(bytes));
    }

    @Test void businessConcurrentApplyHasOneWinnerAndImmutableSnapshot() throws Exception {
        Hiring h=hiring("CONFIRMED");String token=access();var body=Map.of("jobId",h.job().getId(),"cvId",h.cv().getId());
        try(var pool=java.util.concurrent.Executors.newFixedThreadPool(6)) {
            var futures=new ArrayList<java.util.concurrent.Future<Integer>>();
            for(int i=0;i<6;i++) futures.add(pool.submit(()->call(HttpMethod.POST,"/api/v1/candidate/applications",body,token).getStatusCode().value()));
            var statuses=new ArrayList<Integer>();for(var f:futures)statuses.add(f.get(60,java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(1,statuses.stream().filter(v->v==201).count());assertEquals(5,statuses.stream().filter(v->v==409).count());
        }
        UUID application=applications.findByJobIdAndCandidateId(h.job().getId(),candidate.getId()).orElseThrow().getId();
        String before=db.queryForObject("SELECT structured_json_snapshot FROM application_cv_snapshots WHERE application_id=?",String.class,application);
        assertThrows(org.springframework.dao.DataAccessException.class,()->db.update("UPDATE application_cv_snapshots SET cv_title='tampered' WHERE application_id=?",application));
        assertEquals(200,call(HttpMethod.PUT,"/api/v1/candidate/cvs/"+h.cv().getId()+"/draft",Map.of("summary",Map.of("value","Updated professional profile")),token).getStatusCode().value());
        assertEquals(before,db.queryForObject("SELECT structured_json_snapshot FROM application_cv_snapshots WHERE application_id=?",String.class,application));
        assertEquals(409,call(HttpMethod.DELETE,"/api/v1/candidate/cvs/"+h.cv().getId(),null,token).getStatusCode().value());
    }
    @Test void businessDraftCannotApplyAndCandidateCannotManageJobs() throws Exception {
        Hiring h=hiring("DRAFT");String token=access();
        assertEquals(400,call(HttpMethod.POST,"/api/v1/candidate/applications",Map.of("jobId",h.job().getId(),"cvId",h.cv().getId()),token).getStatusCode().value());
        assertEquals(403,call(HttpMethod.POST,"/api/v1/jobs/"+h.job().getId()+"/close",null,token).getStatusCode().value());
        assertEquals(403,call(HttpMethod.DELETE,"/api/v1/jobs/"+h.job().getId(),null,token).getStatusCode().value());
    }
    @Test void lifecycleCloseExpiryAndProtectedDeletionAreEnforcedOverRealHttp() throws Exception {
        String candidateToken=access();
        Hiring stale=hiring("CONFIRMED");
        assertEquals(200,call(HttpMethod.GET,"/api/v1/jobs/"+stale.job().getId(),null,null).getStatusCode().value());
        String staleHr=login(stale.hr()).path("accessToken").asText();
        assertEquals(200,call(HttpMethod.POST,"/api/v1/jobs/"+stale.job().getId()+"/close",null,staleHr).getStatusCode().value());
        var staleApply=call(HttpMethod.POST,"/api/v1/candidate/applications",
                Map.of("jobId",stale.job().getId(),"cvId",stale.cv().getId()),candidateToken);
        assertEquals(400,staleApply.getStatusCode().value());
        assertTrue(staleApply.getBody().contains("Only PUBLISHED jobs accept applications."));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM applications WHERE job_id=?",Integer.class,stale.job().getId()));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM application_cv_snapshots s JOIN applications a ON a.id=s.application_id WHERE a.job_id=?",Integer.class,stale.job().getId()));

        Hiring historical=hiring("CONFIRMED");
        assertEquals(201,call(HttpMethod.POST,"/api/v1/candidate/applications",
                Map.of("jobId",historical.job().getId(),"cvId",historical.cv().getId()),candidateToken).getStatusCode().value());
        String historicalHr=login(historical.hr()).path("accessToken").asText();
        var deletion=call(HttpMethod.DELETE,"/api/v1/jobs/"+historical.job().getId(),null,historicalHr);
        assertEquals(409,deletion.getStatusCode().value());
        assertTrue(deletion.getBody().contains("INVALID_STATE_TRANSITION"));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM applications WHERE job_id=?",Integer.class,historical.job().getId()));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM application_cv_snapshots s JOIN applications a ON a.id=s.application_id WHERE a.job_id=?",Integer.class,historical.job().getId()));

        Hiring expired=hiring("CONFIRMED");
        expired.job().setApplicationDeadline(com.platform.recruitment.job.JobDeadline.today().minusDays(1));
        jobs.saveAndFlush(expired.job());
        var expiredApply=call(HttpMethod.POST,"/api/v1/candidate/applications",
                Map.of("jobId",expired.job().getId(),"cvId",expired.cv().getId()),candidateToken);
        assertEquals(400,expiredApply.getStatusCode().value());
        assertTrue(expiredApply.getBody().contains("deadline has passed"));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM applications WHERE job_id=?",Integer.class,expired.job().getId()));
        var search=call(HttpMethod.GET,"/api/v1/jobs?query="+java.net.URLEncoder.encode(expired.job().getTitle(),java.nio.charset.StandardCharsets.UTF_8),null,null);
        assertEquals(200,search.getStatusCode().value());
        assertFalse(search.getBody().contains(expired.job().getTitle()));
    }
    @Test void businessDecisionAuditAndStaleUpdateAreAtomic() throws Exception {
        Hiring h=hiring("CONFIRMED");String token=access();
        var submitted=call(HttpMethod.POST,"/api/v1/candidate/applications",Map.of("jobId",h.job().getId(),"cvId",h.cv().getId()),token);assertEquals(201,submitted.getStatusCode().value());
        UUID id=UUID.fromString(data(submitted).path("id").asText());String hr=login(h.hr()).path("accessToken").asText();
        String path="/api/v1/recruiter/applications/"+id+"/status";
        assertEquals(200,call(HttpMethod.PUT,path,Map.of("status","SHORTLISTED","expectedStatus","SUBMITTED","decisionNote","HR reviewed evidence"),hr).getStatusCode().value());
        assertEquals(409,call(HttpMethod.PUT,path,Map.of("status","REJECTED","expectedStatus","SUBMITTED"),hr).getStatusCode().value());
        assertEquals(200,call(HttpMethod.PUT,path,Map.of("status","SHORTLISTED","expectedStatus","SHORTLISTED"),hr).getStatusCode().value());
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM application_audit_logs WHERE application_id=?",Integer.class,id));
        assertEquals("SUBMITTED",db.queryForObject("SELECT previous_status FROM application_audit_logs WHERE application_id=?",String.class,id));
        assertEquals("SHORTLISTED",db.queryForObject("SELECT new_status FROM application_audit_logs WHERE application_id=?",String.class,id));
        String detailPath = "/api/v1/candidate/applications/" + id;
        var detail = call(HttpMethod.GET, detailPath, null, token);
        assertEquals(200, detail.getStatusCode().value());
        assertTrue(detail.getHeaders().getCacheControl().contains("no-store"));
        assertEquals("SHORTLISTED", data(detail).path("status").asText());
        assertEquals("CV v1", data(detail).path("cv").path("title").asText());
        assertEquals("Java", data(detail).path("cv").path("declaredSkills").get(0).asText());
        assertFalse(data(detail).path("aiConsent").asBoolean());
        assertEquals(400, call(HttpMethod.GET, detailPath + "/skill-gap", null, token).getStatusCode().value());
        var history = call(HttpMethod.GET, detailPath + "/history", null, token);
        assertEquals("SHORTLISTED", data(history).path("items").get(0).path("to").asText());
        assertFalse(history.getBody().contains("HR reviewed evidence"));
        String otherCandidate = login(actor(Role.CANDIDATE)).path("accessToken").asText();
        for (String suffix : List.of("", "/history", "/skill-gap")) {
            assertEquals(404, call(HttpMethod.GET, detailPath + suffix, null, otherCandidate).getStatusCode().value());
            assertEquals(403, call(HttpMethod.GET, detailPath + suffix, null, hr).getStatusCode().value());
        }
    }
    @Test
    @EnabledIfEnvironmentVariable(named = "MIDCV_TASK_WORKER", matches = "true")
    void candidateRoadmapReadsPinnedVersionsViaRealWorker() throws Exception {
        Hiring fixture = hiring("CONFIRMED");
        db.update("INSERT INTO job_requirements(id,job_id,skill_name,requirement_type,min_years_exp) VALUES (?,?,?,?,?)",
                UUID.randomUUID(), fixture.job().getId(), "Docker", "REQUIRED", 0);
        String token = access();
        var response = call(HttpMethod.POST, "/api/v1/candidate/applications",
                Map.of("jobId", fixture.job().getId(), "cvId", fixture.cv().getId(), "aiAnalysisConsent", true), token);
        assertEquals(201, response.getStatusCode().value(), response.getBody());
        String path = "/api/v1/candidate/applications/" + data(response).path("id").asText();
        assertEquals(1, db.update("UPDATE job_requirements SET skill_name='Kubernetes' WHERE job_id=?", fixture.job().getId()));
        assertEquals(200, call(HttpMethod.PUT, "/api/v1/candidate/cvs/" + fixture.cv().getId() + "/draft",
                Map.of("summary", Map.of("value", "Edited later")), token).getStatusCode().value());
        var detail = data(call(HttpMethod.GET, path, null, token));
        assertEquals(fixture.version().getId().toString(), detail.path("cv").path("versionId").asText());
        assertEquals("Docker", detail.path("pinnedJd").path("requirements").get(0).path("skill").asText());
        assertTrue(detail.path("skillGapAvailable").asBoolean());
        var gap = call(HttpMethod.GET, path + "/skill-gap?locale=en", null, token);
        assertEquals(200, gap.getStatusCode().value(), gap.getBody());
        assertTrue(gap.getBody().contains("MISSING_MANDATORY"));
        assertTrue(gap.getBody().contains("Docker"));
        assertTrue(gap.getBody().contains("Learn the priority skills"));
        var requiredGaps = new ArrayList<String>();
        for (var item : data(gap).path("gap_breakdown")) {
            if ("MISSING_MANDATORY".equals(item.path("category").asText())) requiredGaps.add(item.path("skill_name").asText());
        }
        assertEquals(List.of("Docker"), requiredGaps);
        assertFalse(gap.getBody().contains("Edited later"));
    }

    @Test void businessChatRetryBlockReadAndCompanyOwnership() throws Exception {
        Hiring h=hiring("CONFIRMED");String candidateToken=access();
        var submitted=call(HttpMethod.POST,"/api/v1/candidate/applications",Map.of("jobId",h.job().getId(),"cvId",h.cv().getId()),candidateToken);assertEquals(201,submitted.getStatusCode().value());
        String application=data(submitted).path("id").asText(),hr=login(h.hr()).path("accessToken").asText();
        var opened=call(HttpMethod.POST,"/api/v1/inbox/conversations",Map.of("applicationId",application),hr);assertEquals(200,opened.getStatusCode().value());
        String conversation=data(opened).path("id").asText();
        // The controller returns a UUID directly if no summary envelope is used.
        if(conversation.isBlank())conversation=data(opened).asText();
        String path="/api/v1/inbox/conversations/"+conversation;UUID nonce=UUID.randomUUID();var payload=Map.of("clientId",nonce,"body","Xin chào ứng viên");
        var sent=call(HttpMethod.POST,path+"/messages",payload,hr);assertEquals(200,sent.getStatusCode().value());
        var retry=call(HttpMethod.POST,path+"/messages",payload,hr);assertEquals(data(sent).path("id"),data(retry).path("id"));
        assertEquals(409,call(HttpMethod.POST,path+"/messages",Map.of("clientId",nonce,"body","Different body"),hr).getStatusCode().value());
        assertEquals(1,data(call(HttpMethod.GET,"/api/v1/inbox/unread",null,candidateToken)).path("messages").asInt());
        assertEquals(200,call(HttpMethod.POST,path+"/read",Map.of("through",data(sent).path("id").asText()),candidateToken).getStatusCode().value());
        assertEquals(0,data(call(HttpMethod.GET,"/api/v1/inbox/unread",null,candidateToken)).path("messages").asInt());
        assertEquals(200,call(HttpMethod.POST,path+"/action",Map.of("action","block"),candidateToken).getStatusCode().value());
        assertEquals(403,call(HttpMethod.POST,path+"/messages",Map.of("clientId",UUID.randomUUID(),"body","Blocked send"),hr).getStatusCode().value());
        assertEquals(404,call(HttpMethod.GET,path+"/messages",null,login(actor(Role.HR)).path("accessToken").asText()).getStatusCode().value());
        assertEquals(404,call(HttpMethod.GET,path+"/messages",null,login(actor(Role.ADMIN)).path("accessToken").asText()).getStatusCode().value());
    }
    @Test void businessDraftJobCrudOtherSalaryAndServerSearch() throws Exception {
        Hiring h=hiring("CONFIRMED");String hr=login(h.hr()).path("accessToken").asText();String title="TaskSearch"+UUID.randomUUID();
        Map<String,Object> body=new LinkedHashMap<>(Map.of("title",title,"industry","OTHER","industryOther","Công nghệ mới","seniority","OTHER","seniorityOther","Chuyên gia","description","Java backend","employmentType","OTHER","employmentTypeOther","Dự án","salaryCurrency","USD"));
        body.put("minSalary",1000);body.put("maxSalary",2000);
        body.put("vacancyCount",2);
        body.put("applicationDeadline",com.platform.recruitment.job.JobDeadline.today().plusDays(7).toString());
        var created=call(HttpMethod.POST,"/api/v1/jobs/draft",body,hr);assertEquals(201,created.getStatusCode().value());String id=data(created).path("id").asText();
        assertEquals(200,call(HttpMethod.PUT,"/api/v1/jobs/"+id,body,hr).getStatusCode().value());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/jobs/"+id+"/publish",null,hr).getStatusCode().value());
        var found=call(HttpMethod.GET,"/api/v1/jobs?query="+title,null,null);assertEquals(200,found.getStatusCode().value());
        assertEquals(1,data(found).path("totalElements").asInt());assertEquals("USD",data(found).path("content").get(0).path("salaryCurrency").asText());
        assertEquals(409,call(HttpMethod.DELETE,"/api/v1/jobs/"+id,null,hr).getStatusCode().value());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/jobs/"+id+"/close",null,hr).getStatusCode().value());
        var draft=call(HttpMethod.POST,"/api/v1/jobs/draft",body,hr);assertEquals(200,call(HttpMethod.DELETE,"/api/v1/jobs/"+data(draft).path("id").asText(),null,hr).getStatusCode().value());
    }

    @Test void structuredSalaryModesRoundTripAndKeepTenantBoundary() throws Exception {
        Hiring fixture = hiring("CONFIRMED");
        String owner = login(fixture.hr()).path("accessToken").asText();
        String candidateToken = access();
        String otherHr = login(actor(Role.HR)).path("accessToken").asText();
        Map<String, Object> payload = new LinkedHashMap<>(Map.of(
                "title", "Structured compensation", "industry", "Technology", "seniority", "JUNIOR",
                "description", "Published role with transparent compensation", "employmentType", "ONSITE",
                "salaryCurrency", "USD", "salaryBasis", "NET", "salaryPeriod", "HOUR",
                "applicationDeadline", JobDeadline.today().plusDays(7).toString()));
        payload.put("vacancyCount", 1);
        payload.put("bonusDescription", "Performance bonus");
        payload.put("commissionDescription", "Quarterly commission");
        payload.put("allowanceDescription", "Transport allowance");
        payload.put("salaryMode", "UNDISCLOSED");

        var created = call(HttpMethod.POST, "/api/v1/jobs/draft", payload, owner);
        assertEquals(201, created.getStatusCode().value(), created.getBody());
        String path = "/api/v1/jobs/" + data(created).path("id").asText();
        assertEquals(403, call(HttpMethod.PUT, path, payload, candidateToken).getStatusCode().value());
        var foreignUpdate = call(HttpMethod.PUT, path, payload, otherHr);
        assertTrue(Set.of(403, 404).contains(foreignUpdate.getStatusCode().value()), foreignUpdate.getBody());

        for (String mode : List.of("UNDISCLOSED", "NEGOTIABLE", "FIXED", "RANGE", "FROM", "UP_TO", "STIPEND")) {
            payload.put("salaryMode", mode);
            payload.remove("minSalary");
            payload.remove("maxSalary");
            if (Set.of("FIXED", "RANGE", "FROM", "STIPEND").contains(mode)) payload.put("minSalary", 0);
            if (Set.of("FIXED", "RANGE", "UP_TO", "STIPEND").contains(mode)) {
                payload.put("maxSalary", Set.of("FIXED", "STIPEND").contains(mode) ? 0 : 15);
            }
            var updated = call(HttpMethod.PUT, path, payload, owner);
            assertEquals(200, updated.getStatusCode().value(), updated.getBody());
            assertEquals(mode, data(updated).path("salaryMode").asText());
            var row = db.queryForMap("SELECT * FROM jobs WHERE id=?", UUID.fromString(path.substring(path.lastIndexOf('/') + 1)));
            assertEquals(mode, row.get("salary_mode"));
            assertEquals("NET", row.get("salary_basis"));
            assertEquals("HOUR", row.get("salary_period"));
            assertEquals(payload.get("minSalary"), row.get("min_salary") == null ? null : ((BigDecimal) row.get("min_salary")).intValueExact());
            assertEquals(payload.get("maxSalary"), row.get("max_salary") == null ? null : ((BigDecimal) row.get("max_salary")).intValueExact());
        }
        assertEquals(200, call(HttpMethod.POST, path + "/publish", null, owner).getStatusCode().value());
        var publicJob = data(call(HttpMethod.GET, path, null, null));
        assertEquals("STIPEND", publicJob.path("salaryMode").asText());
        assertEquals("USD", publicJob.path("salaryCurrency").asText());
        assertEquals("Transport allowance", publicJob.path("allowanceDescription").asText());
        assertEquals("Performance bonus", publicJob.path("bonusDescription").asText());
        assertEquals("Quarterly commission", publicJob.path("commissionDescription").asText());
        payload.put("salaryMode", "RANGE");
        payload.put("minSalary", 100);
        payload.put("maxSalary", 99);
        assertEquals(400, call(HttpMethod.PUT, path, payload, owner).getStatusCode().value());
    }

    @Test void featuredSearchAppliesPromotionBeforePaginationAndMatchesSkills() throws Exception {
        Hiring employer = hiring("CONFIRMED");
        String owner = login(employer.hr()).path("accessToken").asText();
        String token = "Discovery" + UUID.randomUUID().toString().replace("-", "");
        List<String> ids = new ArrayList<>();
        for (int index = 0; index < 3; index++) {
            var draft = call(HttpMethod.POST, "/api/v1/jobs/draft", Map.of(
                    "title", "Search fixture " + index, "industry", "Technology", "seniority", "JUNIOR",
                    "description", "Test publication", "employmentType", "ONSITE", "vacancyCount", 1,
                    "applicationDeadline", JobDeadline.today().plusDays(7).toString(),
                    "requirements", List.of(Map.of("skillName", token, "type", "REQUIRED"))), owner);
            assertEquals(201, draft.getStatusCode().value(), draft.getBody());
            String id = data(draft).path("id").asText();
            assertEquals(200, call(HttpMethod.POST, "/api/v1/jobs/" + id + "/publish", null, owner).getStatusCode().value());
            ids.add(id);
        }
        db.update("UPDATE jobs SET promoted_until=now()+interval '1 day' WHERE id=?", UUID.fromString(ids.get(0)));
        db.update("UPDATE jobs SET promoted_until=now()-interval '1 day' WHERE id=?", UUID.fromString(ids.get(1)));
        String search = "/api/v1/jobs?industry=Technology&query=" + token + "&size=1&page=";
        List<String> actual = new ArrayList<>();
        for (int page = 0; page < 3; page++) {
            var response = data(call(HttpMethod.GET, search + page, null, null));
            assertEquals(3, response.path("totalElements").asInt());
            actual.add(response.path("content").get(0).path("id").asText());
        }
        assertEquals(List.of(ids.get(0), ids.get(2), ids.get(1)), actual);
    }

    @Test void businessEvidenceHashAndPermissionMatrix() throws Exception {
        Hiring h=hiring("DRAFT");UUID certificate=UUID.randomUUID();
        h.version().setStructuredJsonContent("{\"summary\":\"Java backend\",\"certifications\":[{\"id\":\""+certificate+"\",\"name\":\"Fixture certificate\"}]}");versions.saveAndFlush(h.version());
        byte[] bytes="%PDF-1.7\nDurable evidence fixture".getBytes(java.nio.charset.StandardCharsets.UTF_8);String candidateToken=access();
        var parts=new LinkedMultiValueMap<String,Object>();parts.add("file",new ByteArrayResource(bytes){@Override public String getFilename(){return "certificate.pdf";}});parts.add("itemType","CERTIFICATION");parts.add("itemId",certificate.toString());
        var headers=new HttpHeaders();headers.setBearerAuth(candidateToken);headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        var uploaded=http.postForEntity("/api/v1/candidate/cvs/"+h.cv().getId()+"/attachments",new HttpEntity<>(parts,headers),String.class);
        assertEquals(201,uploaded.getStatusCode().value());JsonNode metadata=data(uploaded);
        assertEquals(bytes.length,metadata.path("file_size").asInt());assertEquals(Documents.shaHex(bytes),metadata.path("sha256").asText());
        String path=metadata.path("preview_url").asText();
        assertEquals(403,call(HttpMethod.GET,path,null,login(h.hr()).path("accessToken").asText()).getStatusCode().value());
        h.version().setStatus("CONFIRMED");h.version().setStructuredJsonContent(db.queryForObject("SELECT structured_json_content FROM cv_versions WHERE id=?",String.class,h.version().getId()));versions.saveAndFlush(h.version());
        Application app=applications.saveAndFlush(Application.builder().candidate(candidate).job(h.job()).appliedCv(h.cv()).appliedCvVersion(h.version()).status(ApplicationStatus.SUBMITTED).build());
        db.update("INSERT INTO application_cv_snapshots(id,application_id,cv_title,raw_text_snapshot,structured_json_snapshot) VALUES(?,?,?,?,?)",UUID.randomUUID(),app.getId(),"Fixture","Java backend",h.version().getStructuredJsonContent());
        for(String token:List.of(candidateToken,login(h.hr()).path("accessToken").asText(),login(actor(Role.ADMIN)).path("accessToken").asText())){
            HttpHeaders auth=new HttpHeaders();auth.setBearerAuth(token);var response=http.exchange(path,HttpMethod.GET,new HttpEntity<>(auth),byte[].class);
            assertEquals(200,response.getStatusCode().value());assertArrayEquals(bytes,response.getBody());assertEquals("nosniff",response.getHeaders().getFirst("X-Content-Type-Options"));
        }
        assertEquals(403,call(HttpMethod.GET,path,null,login(actor(Role.HR)).path("accessToken").asText()).getStatusCode().value());
        assertEquals(403,call(HttpMethod.GET,path,null,login(actor(Role.CANDIDATE)).path("accessToken").asText()).getStatusCode().value());
    }
    @Test void businessAdminUserCountsAndRoleMatrix() throws Exception {
        User admin=actor(Role.ADMIN);String token=login(admin).path("accessToken").asText();
        var response=call(HttpMethod.GET,"/api/v1/admin/users?size=1",null,token);assertEquals(200,response.getStatusCode().value());
        assertEquals(db.queryForObject("SELECT COUNT(*) FROM users",Long.class).longValue(),data(response).path("totalElements").asLong());
        assertTrue(data(response).path("content").size()<=1);
        assertEquals(403,call(HttpMethod.GET,"/api/v1/admin/users",null,access()).getStatusCode().value());
        assertEquals(401,call(HttpMethod.GET,"/api/v1/admin/users",null,null).getStatusCode().value());
        assertEquals(403,call(HttpMethod.POST,"/api/v1/jobs/draft",Map.of(),token).getStatusCode().value());
    }
    @Test void businessHttpSecurityMatrixCoversRolesTokensAndTenantOwnership() throws Exception {
        Hiring h = hiring("CONFIRMED");
        String candidateToken = access();
        var submitted = call(HttpMethod.POST, "/api/v1/candidate/applications",
                Map.of("jobId", h.job().getId(), "cvId", h.cv().getId()), candidateToken);
        assertEquals(201, submitted.getStatusCode().value());
        UUID applicationId = UUID.fromString(data(submitted).path("id").asText());

        User hrB = actor(Role.HR);
        Company companyB = companies.saveAndFlush(Company.builder()
                .name("Tenant B " + UUID.randomUUID())
                .verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE)
                .build());
        recruiters.saveAndFlush(RecruiterProfile.builder()
                .user(hrB).company(companyB).fullName("Tenant B recruiter").build());

        String hrAToken = login(h.hr()).path("accessToken").asText();
        String hrBToken = login(hrB).path("accessToken").asText();
        String adminToken = login(actor(Role.ADMIN)).path("accessToken").asText();
        String refreshToken = login(h.hr()).path("refreshToken").asText();

        // Role boundaries at the HTTP filter chain.
        assertEquals(401, call(HttpMethod.GET, "/api/v1/admin/users", null, null).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/admin/users", null, candidateToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/admin/users", null, hrAToken).getStatusCode().value());
        assertEquals(200, call(HttpMethod.GET, "/api/v1/admin/users?size=1", null, adminToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/recruiter/jobs", null, candidateToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/candidate/applications", null, hrAToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.POST, "/api/v1/jobs/draft", Map.of(), adminToken).getStatusCode().value());

        // A refresh token or a query-string token must never authenticate an API request.
        assertEquals(401, call(HttpMethod.GET, "/api/v1/admin/users", null, refreshToken).getStatusCode().value());
        var queryToken = http.getForEntity("/api/v1/admin/users?access_token=" + adminToken, String.class);
        assertEquals(401, queryToken.getStatusCode().value());

        // Public job detail is intentionally public; recruiter-only resources are tenant-scoped.
        assertEquals(200, call(HttpMethod.GET, "/api/v1/jobs/" + h.job().getId(), null, null).getStatusCode().value());
        assertEquals(200, call(HttpMethod.GET, "/api/v1/recruiter/jobs/" + h.job().getId(), null, hrAToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/recruiter/jobs/" + h.job().getId(), null, hrBToken).getStatusCode().value());
        assertEquals(200, call(HttpMethod.GET, "/api/v1/recruiter/applications/" + applicationId, null, hrAToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/recruiter/applications/" + applicationId, null, hrBToken).getStatusCode().value());
        assertEquals(403, call(HttpMethod.GET, "/api/v1/recruiter/applications/" + applicationId, null, candidateToken).getStatusCode().value());
    }

    @Test void businessAdminDataCountsReconcileAcrossUsersJobsReportsTaxonomyAndAudit() throws Exception {
        Hiring h = hiring("CONFIRMED");
        User admin = actor(Role.ADMIN);
        User otherHr = actor(Role.HR);
        String adminToken = login(admin).path("accessToken").asText();
        String candidateToken = access();
        String hrToken = login(otherHr).path("accessToken").asText();

        reports.saveAndFlush(SystemReport.builder()
                .reporter(user)
                .targetType(ReportTargetType.JOB)
                .targetId(h.job().getId())
                .reason("SPAM")
                .details("Disposable HTTP reconciliation fixture")
                .status(ReportStatus.PENDING)
                .build());

        // Generate at least one new audit event in this disposable database.
        assertEquals(200, call(HttpMethod.POST, "/api/v1/admin/jobs/" + h.job().getId() + "/suspend",
                Map.of("reason", "Reconciliation test moderation"), adminToken).getStatusCode().value());

        Map<String, Long> sqlCounts = new LinkedHashMap<>();
        sqlCounts.put("users", db.queryForObject("SELECT COUNT(*) FROM users", Long.class));
        sqlCounts.put("jobs", db.queryForObject("SELECT COUNT(*) FROM jobs", Long.class));
        sqlCounts.put("reports", db.queryForObject("SELECT COUNT(*) FROM system_reports", Long.class));
        sqlCounts.put("taxonomy", db.queryForObject("SELECT COUNT(*) FROM taxonomy_skills", Long.class));
        sqlCounts.put("audit", db.queryForObject("SELECT COUNT(*) FROM admin_audit_logs", Long.class));

        Map<String, String> endpoints = Map.of(
                "users", "/api/v1/admin/users?size=100",
                "jobs", "/api/v1/admin/jobs?size=100",
                "reports", "/api/v1/admin/reports?size=100",
                "taxonomy", "/api/v1/admin/taxonomy/skills?size=100",
                "audit", "/api/v1/admin/audit-logs?size=100");
        for (var entry : endpoints.entrySet()) {
            var response = call(HttpMethod.GET, entry.getValue(), null, adminToken);
            assertEquals(200, response.getStatusCode().value(), "Admin endpoint " + entry.getKey());
            assertEquals(sqlCounts.get(entry.getKey()).longValue(),
                    data(response).path("totalElements").asLong(),
                    "API totalElements must reconcile with SQL for " + entry.getKey());
            assertEquals(403, call(HttpMethod.GET, entry.getValue(), null, hrToken).getStatusCode().value(),
                    "HR must not access Admin " + entry.getKey());
            assertEquals(403, call(HttpMethod.GET, entry.getValue(), null, candidateToken).getStatusCode().value(),
                    "Candidate must not access Admin " + entry.getKey());
        }
    }

    @Test void businessCompanyOnboardingVerificationChangesAndAudit() throws Exception {
        User hrUser = actor(Role.HR);
        Company company = companies.saveAndFlush(Company.builder()
                .name("Onboarding " + UUID.randomUUID())
                .taxCode("TAX-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12))
                .verificationStatus(CompanyVerification.PENDING)
                .operationalStatus(CompanyOperationalStatus.ACTIVE)
                .build());
        recruiters.saveAndFlush(RecruiterProfile.builder()
                .user(hrUser).company(company).fullName("Onboarding HR").build());
        User adminUser = actor(Role.ADMIN);
        String hrToken = login(hrUser).path("accessToken").asText();
        String adminToken = login(adminUser).path("accessToken").asText();
        String adminCompanyPath = "/api/v1/admin/companies/" + company.getId();
        Job draft = jobs.saveAndFlush(Job.builder().company(company).title("Marketing assistant")
                .description("Prepare and review the campaign report").industry("MARKETING").seniority("JUNIOR").status(JobStatus.DRAFT)
                .vacancyCount(1).applicationDeadline(java.time.LocalDate.now().plusDays(5)).build());
        String publishPath = "/api/v1/jobs/" + draft.getId() + "/publish";

        var initial = call(HttpMethod.GET, "/api/v1/recruiter/company", null, hrToken);
        assertEquals(200, initial.getStatusCode().value());
        assertEquals("PENDING", data(initial).path("verificationStatus").asText());

        var submitted = call(HttpMethod.POST, "/api/v1/recruiter/company/submit-verification", null, hrToken);
        assertEquals(200, submitted.getStatusCode().value());
        assertEquals("PENDING", data(submitted).path("verificationStatus").asText());

        assertEquals(200, call(HttpMethod.POST,
                adminCompanyPath + "/verification/start-review",
                Map.of("reason", "Reviewer started company onboarding verification"), adminToken).getStatusCode().value());
        assertEquals("UNDER_REVIEW", db.queryForObject(
                "SELECT verification_status FROM companies WHERE id=?", String.class, company.getId()));

        assertEquals(200, call(HttpMethod.POST,
                adminCompanyPath + "/verification/request-changes",
                Map.of("reason", "Please add a complete business website and company profile"), adminToken).getStatusCode().value());
        assertEquals("CHANGES_REQUESTED", db.queryForObject(
                "SELECT verification_status FROM companies WHERE id=?", String.class, company.getId()));
        var requestedChanges = call(HttpMethod.GET, "/api/v1/recruiter/company", null, hrToken);
        assertEquals(200, requestedChanges.getStatusCode().value());
        assertEquals("Please add a complete business website and company profile",
                data(requestedChanges).path("verificationReason").asText());
        assertEquals(403, call(HttpMethod.POST, publishPath, null, hrToken).getStatusCode().value());

        assertEquals(200, call(HttpMethod.PUT, "/api/v1/recruiter/company",
                Map.of("website", "https://onboarding-fixture.invalid", "description", "Updated verification evidence"), hrToken).getStatusCode().value());
        var resubmitted = call(HttpMethod.POST, "/api/v1/recruiter/company/submit-verification", null, hrToken);
        assertEquals(200, resubmitted.getStatusCode().value());
        assertEquals("PENDING", data(resubmitted).path("verificationStatus").asText());

        var approved = call(HttpMethod.POST, adminCompanyPath + "/verification/approve",
                Map.of("reason", "Verification evidence accepted"), adminToken);
        assertEquals(200, approved.getStatusCode().value());
        assertEquals("VERIFIED", data(approved).path("verificationStatus").asText());
        assertEquals(adminUser.getEmail(), data(approved).path("reviewedByEmail").asText(),
                "Approval response must map the lazy reviewer association inside the transaction");

        // Re-read through the real HTTP endpoint with Open Session in View disabled.
        var adminDetail = call(HttpMethod.GET, adminCompanyPath, null, adminToken);
        assertEquals(200, adminDetail.getStatusCode().value());
        assertEquals(adminUser.getEmail(), data(adminDetail).path("reviewedByEmail").asText());
        assertFalse(adminDetail.getBody().contains("passwordHash"));
        assertFalse(adminDetail.getBody().contains("hibernateLazyInitializer"));

        var recruiterCompany = call(HttpMethod.GET, "/api/v1/recruiter/company", null, hrToken);
        assertEquals(200, recruiterCompany.getStatusCode().value());
        assertEquals("VERIFIED", data(recruiterCompany).path("verificationStatus").asText());
        assertFalse(recruiterCompany.getBody().contains("hibernateLazyInitializer"));
        var published = call(HttpMethod.POST, publishPath, null, hrToken);
        assertEquals(200, published.getStatusCode().value());
        assertEquals("PUBLISHED", data(published).path("status").asText());
        assertEquals(200, call(HttpMethod.GET, "/api/v1/jobs/" + draft.getId(), null, null).getStatusCode().value());

        assertEquals(5L, db.queryForObject(
                "SELECT COUNT(*) FROM admin_audit_logs WHERE target_type='COMPANY' AND target_id=? " +
                        "AND action IN ('RECRUITER_SUBMIT_VERIFICATION','COMPANY_VERIFICATION_UNDER_REVIEW'," +
                        "'COMPANY_VERIFICATION_CHANGES_REQUESTED','COMPANY_VERIFICATION_VERIFIED')",
                Long.class, company.getId()).longValue());
    }

    @Test void businessCompanySuspensionAppealAndAudit() throws Exception {
        Hiring h=hiring("CONFIRMED");User admin=actor(Role.ADMIN);String adminToken=login(admin).path("accessToken").asText(),hr=login(h.hr()).path("accessToken").asText();
        assertEquals(200,call(HttpMethod.POST,"/api/v1/admin/companies/"+h.company().getId()+"/verification/suspend",Map.of("reason","Disposable acceptance suspension"),adminToken).getStatusCode().value());
        assertEquals(403,call(HttpMethod.POST,"/api/v1/jobs/"+h.job().getId()+"/publish",null,hr).getStatusCode().value());
        var submitted=call(HttpMethod.POST,"/api/v1/recruiter/appeals",Map.of("subject","Request review","content","Please review the fixture suspension"),hr);assertEquals(201,submitted.getStatusCode().value());
        String appeal=data(submitted).path("id").asText();
        assertEquals(409,call(HttpMethod.POST,"/api/v1/recruiter/appeals",Map.of("subject","Duplicate","content","Duplicate open appeal"),hr).getStatusCode().value());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/admin/appeals/"+appeal+"/review",null,adminToken).getStatusCode().value());
        assertEquals(200,call(HttpMethod.POST,"/api/v1/admin/appeals/"+appeal+"/approve",Map.of("resolutionNote","Evidence reviewed; lift suspension"),adminToken).getStatusCode().value());
        assertEquals("ACTIVE",db.queryForObject("SELECT operational_status FROM companies WHERE id=?",String.class,h.company().getId()));
        assertTrue(db.queryForObject("SELECT COUNT(*) FROM admin_audit_logs WHERE target_id=?",Integer.class,h.company().getId())>=2);
    }
}
