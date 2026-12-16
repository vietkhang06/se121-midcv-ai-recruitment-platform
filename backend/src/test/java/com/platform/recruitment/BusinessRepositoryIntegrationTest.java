package com.platform.recruitment;

import com.platform.recruitment.admin.repository.*;
import com.platform.recruitment.admin.service.*;
import com.platform.recruitment.ai.AiClient;
import com.platform.recruitment.application.Application;
import com.platform.recruitment.application.ApplicationRepository;
import com.platform.recruitment.candidate.CandidateProfile;
import com.platform.recruitment.candidate.CandidateProfileRepository;
import com.platform.recruitment.company.*;
import com.platform.recruitment.cv.CVRepository;
import com.platform.recruitment.job.*;
import com.platform.recruitment.matching.CandidateRankingService;
import com.platform.recruitment.matching.MatchResult;
import com.platform.recruitment.matching.MatchResultRepository;
import com.platform.recruitment.taxonomy.TaxonomyService;
import com.platform.recruitment.user.*;
import java.math.BigDecimal;
import java.util.*;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.test.context.ContextConfiguration;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Real JPA/SQL on H2; PostgreSQL migration and concurrency acceptance are separate. */
@DataJpaTest(properties={"spring.flyway.enabled=false","spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:business-spec;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa","spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect"})
@org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase(replace=org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase.Replace.NONE)
@ContextConfiguration(classes=BusinessRepositoryIntegrationTest.ConfigurationForTest.class)
class BusinessRepositoryIntegrationTest {
    @Configuration @EnableAutoConfiguration
    @EntityScan("com.platform.recruitment")
    @EnableJpaRepositories(basePackageClasses={UserRepository.class,JobRepository.class,MatchResultRepository.class})
    static class ConfigurationForTest {}
    @Autowired JobRepository jobs; @Autowired UserRepository users; @Autowired EntityManager em;
    @Autowired MatchResultRepository matches;

    Company company(String name,CompanyOperationalStatus status) {
        Company c=Company.builder().name(name).verificationStatus(CompanyVerification.VERIFIED).operationalStatus(status).build();em.persist(c);return c;
    }
    Job job(Company c,String title,JobStatus status) {
        Job j=Job.builder().company(c).title(title).industry("Technology").seniority("Junior").description("Java backend").location("Hồ Chí Minh").status(status).responsibilities(List.of("Maintain REST APIs")).build();return jobs.saveAndFlush(j);
    }
    JobService service() {return new JobService(jobs,mock(RecruiterProfileRepository.class));}
    @Test void serverSearchEscapesPercentAndUnderscoreLiterally() {
        Company c=company("Search fixture",CompanyOperationalStatus.ACTIVE);
        job(c,"100% Java_backend",JobStatus.PUBLISHED);job(c,"100 JavaXbackend",JobStatus.PUBLISHED);
        var result=service().searchPublishedJobs(null,"% Java_",null,0,10,"createdAt","desc");
        assertEquals(1,result.getTotalElements());assertEquals("100% Java_backend",result.getContent().getFirst().getTitle());
    }
    @Test void searchCombinesVisibilityCompanyLocationAndPagination() {
        Company active=company("Open fixture",CompanyOperationalStatus.ACTIVE),suspended=company("Closed fixture",CompanyOperationalStatus.SUSPENDED);
        job(active,"Java one",JobStatus.PUBLISHED);job(active,"Java two",JobStatus.PUBLISHED);job(active,"Java draft",JobStatus.DRAFT);job(suspended,"Java suspended",JobStatus.PUBLISHED);
        var result=service().searchPublishedJobs("technology","Java","Chí Minh",0,1,"title","asc");
        assertEquals(2,result.getTotalElements());assertEquals(2,result.getTotalPages());assertEquals(1,result.getContent().size());
    }
    @Test void responsibilitiesSurviveJpaRoundTrip() {
        var j=job(company("JD fixture",CompanyOperationalStatus.ACTIVE),"JD",JobStatus.DRAFT);UUID id=j.getId();em.clear();
        assertEquals(List.of("Maintain REST APIs"),jobs.findById(id).orElseThrow().getResponsibilities());
    }
    @Test void rankingPagesPreserveEligibilityPriorityAndStableGlobalRanks() {
        var company = company("Ranking fixture", CompanyOperationalStatus.ACTIVE);
        var job = job(company, "Ranked JD", JobStatus.PUBLISHED);
        var otherJob = job(company, "Other JD", JobStatus.PUBLISHED);

        recordMatch(job, "Required complete", "PGVECTOR_READY", 80, 0, true, true);
        recordMatch(job, "Required missing", "PGVECTOR_READY", 90, 1, true, true);
        recordMatch(job, "Provisional", "PENDING_VECTOR", 99, 0, true, true);
        recordMatch(job, "Legacy", null, 70, 1, null, false);
        recordMatch(job, "Stale", "STALE_POLICY", 100, 0, true, true);
        recordMatch(job, "Insufficient", "INSUFFICIENT_DATA", 100, 0, true, true);
        recordMatch(job, "Non-consent", "PGVECTOR_READY", 100, 0, true, false);
        recordMatch(job, "Non-eligible", "PGVECTOR_READY", 100, 0, false, true);
        recordMatch(otherJob, "Another job", "PGVECTOR_READY", 100, 0, true, true);
        em.flush();
        em.clear();

        var service = new CandidateRankingService(matches);
        var page = service.getRankedCandidatesPage(job.getId(), null, 1, 2, null, null);
        assertEquals(4, page.getTotalElements());
        assertEquals(2, page.getTotalPages());
        assertEquals(List.of("Provisional", "Legacy"),
                page.getContent().stream().map(entry -> entry.getCandidateName()).toList());
        assertEquals(List.of(3, 4), page.getContent().stream().map(entry -> entry.getRank()).toList());
        var firstPage = service.getRankedCandidatesPage(job.getId(), null, 0, 2, null, null);
        assertEquals(List.of("Required complete", "Required missing"),
                firstPage.getContent().stream().map(entry -> entry.getCandidateName()).toList());
        var filtered = service.getRankedCandidatesPage(job.getId(), BigDecimal.valueOf(85), 0, 10, null, null);
        assertEquals(List.of("Required missing", "Provisional"),
                filtered.getContent().stream().map(entry -> entry.getCandidateName()).toList());
        assertTrue(service.getRankedCandidatesPage(job.getId(), null, 10, 2, null, null).getContent().isEmpty());
    }

    private void recordMatch(Job job, String name, String status, int score, int missing,
                             Boolean eligible, boolean consent) {
        User user = User.builder().email(UUID.randomUUID() + "@ranking.example.invalid")
                .passwordHash("fixture").role(Role.CANDIDATE).build();
        em.persist(user);
        var candidate = CandidateProfile.builder().user(user).fullName(name).build();
        em.persist(candidate);
        var application = Application.builder().job(job).candidate(candidate)
                .aiAnalysisConsent(consent).aiConsentVersion(eligible == null ? null : "quick-apply-v1")
                .aiScoringEligibleSnapshot(eligible).build();
        em.persist(application);
        em.persist(MatchResult.builder().application(application).status(status)
                .coreScore(BigDecimal.valueOf(score)).overallScore(BigDecimal.valueOf(score))
                .requiredSkillsMissing(missing).build());
    }

    @Test void adminUserFiltersUseOneServerPageAndExactAccountStatus() {
        for(Role role:List.of(Role.CANDIDATE,Role.HR,Role.ADMIN)){
            User u=User.builder().email(role.name().toLowerCase()+"@filter.example.invalid").passwordHash("fixture").role(role).build();
            if(role==Role.HR)u.deactivate();users.saveAndFlush(u);
        }
        var service=new AdminService(users,mock(CandidateProfileRepository.class),mock(RecruiterProfileRepository.class),mock(CompanyRepository.class),jobs,mock(SystemReportRepository.class),mock(AdminAuditLogRepository.class),mock(AdminAuditLogService.class),mock(AiClient.class),mock(TaxonomyService.class),mock(CVRepository.class),mock(ApplicationRepository.class),mock(com.platform.recruitment.company.service.CompanyVerificationService.class));
        var result=service.listUsers("filter.example.invalid",Role.HR,AccountStatus.DEACTIVATED,PageRequest.of(0,1));
        assertEquals(1,result.getTotalElements());assertEquals(AccountStatus.DEACTIVATED,result.getContent().getFirst().getAccountStatus());
        assertEquals(3,service.listUsers("filter.example.invalid",null,null,PageRequest.of(0,2)).getTotalElements());
        assertEquals(1,users.countByAccountStatus(AccountStatus.DEACTIVATED));assertEquals(0,users.countByAccountStatus(AccountStatus.SUSPENDED));
    }
}
