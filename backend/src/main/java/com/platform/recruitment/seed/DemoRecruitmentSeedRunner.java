package com.platform.recruitment.seed;

import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyOperationalStatus;
import com.platform.recruitment.company.CompanyRepository;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.company.RecruiterProfile;
import com.platform.recruitment.company.RecruiterProfileRepository;
import com.platform.recruitment.embedding.VersionedEmbeddingLifecycle;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobRepository;
import com.platform.recruitment.job.JobRequirement;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.job.RequirementType;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import com.platform.recruitment.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Local/dev-only idempotent seeder for 5 demo companies, 5 HR accounts, and 20 job postings.
 * Never activates unless {@code midcv.demo-seed.enabled=true} on a non-production profile
 * with a local database URL and {@code MIDCV_DEMO_HR_PASSWORD} configured.
 */
@Component
@ConditionalOnProperty(name = "midcv.demo-seed.enabled", havingValue = "true")
public class DemoRecruitmentSeedRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoRecruitmentSeedRunner.class);
    private static final String DEMO_HEADER = "Tin tuyển dụng giả lập dùng để kiểm thử MidCV";

    private final UserRepository userRepository;
    private final CompanyRepository companyRepository;
    private final RecruiterProfileRepository recruiterProfileRepository;
    private final JobRepository jobRepository;
    private final PasswordEncoder passwordEncoder;
    private final Environment environment;
    private final ConfigurableApplicationContext context;
    private final TransactionTemplate transactionTemplate;
    private final VersionedEmbeddingLifecycle vectorLifecycle;

    @Value("${midcv.demo-seed.hr-password:${MIDCV_DEMO_HR_PASSWORD:}}")
    private String demoHrPassword;

    @Value("${midcv.demo-seed.exit-after:false}")
    private boolean exitAfter;

    @Value("${spring.datasource.url:}")
    private String datasourceUrl;

    public DemoRecruitmentSeedRunner(
            UserRepository userRepository,
            CompanyRepository companyRepository,
            RecruiterProfileRepository recruiterProfileRepository,
            JobRepository jobRepository,
            PasswordEncoder passwordEncoder,
            Environment environment,
            ConfigurableApplicationContext context,
            TransactionTemplate transactionTemplate,
            @Autowired(required = false) VersionedEmbeddingLifecycle vectorLifecycle) {
        this.userRepository = userRepository;
        this.companyRepository = companyRepository;
        this.recruiterProfileRepository = recruiterProfileRepository;
        this.jobRepository = jobRepository;
        this.passwordEncoder = passwordEncoder;
        this.environment = environment;
        this.context = context;
        this.transactionTemplate = transactionTemplate;
        this.vectorLifecycle = vectorLifecycle;
    }

    @Override
    public void run(String... args) {
        validateEnvironment();
        transactionTemplate.executeWithoutResult(status -> seedDemoData());
        if (exitAfter) {
            int code = SpringApplication.exit(context, () -> 0);
            System.exit(code);
        }
    }

    private void seedDemoData() {

        int createdCompanies = 0;
        int createdHrs = 0;
        int createdJobs = 0;
        int totalPublished = 0;
        int totalDraft = 0;
        int totalClosed = 0;

        List<CompanySeed> seeds = buildSeeds();
        for (CompanySeed seed : seeds) {
            User hrUser = userRepository.findByEmail(seed.hrEmail()).orElse(null);
            if (hrUser == null) {
                hrUser = User.builder()
                        .email(seed.hrEmail())
                        .passwordHash(passwordEncoder.encode(demoHrPassword))
                        .role(Role.HR)
                        .isActive(true)
                        .emailVerified(true)
                        .build();
                hrUser = userRepository.save(hrUser);
                createdHrs++;
            } else if (hrUser.getRole() != Role.HR) {
                throw new IllegalStateException("Existing account for demo HR email has non-HR role: " + seed.hrEmail());
            }

            Company company = findExactCompany(seed.companyName());
            if (company == null) {
                company = Company.builder()
                        .name(seed.companyName())
                        .industry(seed.industry())
                        .size(seed.size())
                        .website(seed.website())
                        .address(seed.address())
                        .contactPhone(seed.phone())
                        .description(seed.description())
                        .descriptionHtml("<p>" + seed.description() + "</p>")
                        .verificationStatus(CompanyVerification.VERIFIED)
                        .operationalStatus(CompanyOperationalStatus.ACTIVE)
                        .trustLevel(2)
                        .reviewedAt(ZonedDateTime.now())
                        .reviewNotes("Local demo company seeded for MidCV testing.")
                        .build();
                company = companyRepository.save(company);
                createdCompanies++;
            }

            RecruiterProfile profile = recruiterProfileRepository.findByUserId(hrUser.getId()).orElse(null);
            if (profile == null) {
                profile = RecruiterProfile.builder()
                        .user(hrUser)
                        .company(company)
                        .fullName(seed.hrFullName())
                        .phone(seed.phone())
                        .build();
                recruiterProfileRepository.saveAndFlush(profile);
            } else if (profile.getCompany() == null) {
                profile.setCompany(company);
                recruiterProfileRepository.saveAndFlush(profile);
            }

            List<Job> existingJobs = jobRepository.findByCompanyId(company.getId());
            for (JobSeed jobSeed : seed.jobs()) {
                Job existing = existingJobs.stream()
                        .filter(j -> j.getTitle().equalsIgnoreCase(jobSeed.title()))
                        .findFirst()
                        .orElse(null);
                if (existing == null) {
                    Job created = createJob(company, jobSeed);
                    if (created.getStatus() == JobStatus.PUBLISHED && vectorLifecycle != null) {
                        vectorLifecycle.prepareJob(created);
                    }
                    createdJobs++;
                    existing = created;
                }
                if (existing.getStatus() == JobStatus.PUBLISHED) totalPublished++;
                else if (existing.getStatus() == JobStatus.DRAFT) totalDraft++;
                else if (existing.getStatus() == JobStatus.CLOSED) totalClosed++;
            }
        }

        log.info("MidCV demo seed finished: {} companies ({} new), {} HR accounts ({} new), {} jobs ({} new: {} PUBLISHED, {} DRAFT, {} CLOSED).",
                seeds.size(), createdCompanies, seeds.size(), createdHrs,
                totalPublished + totalDraft + totalClosed, createdJobs,
                totalPublished, totalDraft, totalClosed);
    }

    private void validateEnvironment() {
        if (environment.acceptsProfiles(Profiles.of("prod", "production"))) {
            throw new IllegalStateException("Refusing to run demo seed in prod/production profile.");
        }
        String urlLower = datasourceUrl == null ? "" : datasourceUrl.toLowerCase(Locale.ROOT);
        if (!urlLower.contains("localhost") && !urlLower.contains("127.0.0.1")) {
            throw new IllegalStateException("Refusing to run demo seed against non-local datasource URL.");
        }
        if (demoHrPassword == null || demoHrPassword.isBlank()) {
            throw new IllegalStateException("MIDCV_DEMO_HR_PASSWORD environment variable must be set to run demo seed.");
        }
    }

    private Company findExactCompany(String name) {
        return companyRepository.findByNameContainingIgnoreCase(name, Pageable.unpaged())
                .getContent()
                .stream()
                .filter(c -> c.getName().equalsIgnoreCase(name))
                .findFirst()
                .orElse(null);
    }

    private Job createJob(Company company, JobSeed seed) {
        String fullDescription = DEMO_HEADER + "\n\n"
                + seed.summary() + "\n\n"
                + "Trách nhiệm chính:\n- " + String.join("\n- ", seed.responsibilities()) + "\n\n"
                + "Yêu cầu ứng viên:\n" + seed.requirementsText() + "\n\n"
                + "Quyền lợi:\n" + seed.benefitsText();

        StringBuilder descHtml = new StringBuilder()
                .append("<p><strong>").append(DEMO_HEADER).append("</strong></p>")
                .append("<p>").append(seed.summary()).append("</p>")
                .append("<h3>Yêu cầu ứng viên</h3><p>").append(seed.requirementsText().replace("\n", "<br/>")).append("</p>")
                .append("<h3>Quyền lợi</h3><p>").append(seed.benefitsText().replace("\n", "<br/>")).append("</p>");

        StringBuilder respHtml = new StringBuilder("<ul>");
        for (String r : seed.responsibilities()) {
            respHtml.append("<li>").append(r).append("</li>");
        }
        respHtml.append("</ul>");

        Job job = Job.builder()
                .company(company)
                .title(seed.title())
                .industry(seed.industry())
                .seniority(seed.seniority())
                .status(seed.status())
                .aiScreeningPolicyVersion(1)
                .minSalary(seed.negotiable() ? null : BigDecimal.valueOf(seed.minSalary()))
                .maxSalary(seed.negotiable() ? null : BigDecimal.valueOf(seed.maxSalary()))
                .salaryNegotiable(seed.negotiable())
                .salaryCurrency("VND")
                .location(seed.location())
                .employmentType(seed.employmentType())
                .vacancyCount(seed.vacancies())
                .applicationDeadline(LocalDate.now().plusDays(45))
                .workAddress(seed.workAddress())
                .workingTime(seed.workingTime())
                .applicationInstructions("Ứng tuyển trực tiếp trên MidCV bằng CV đã xác nhận.")
                .description(fullDescription)
                .descriptionHtml(descHtml.toString())
                .responsibilities(seed.responsibilities())
                .responsibilitiesHtml(respHtml.toString())
                .candidateRequirements(seed.requirementsText())
                .benefitsContent(seed.benefitsText())
                .occupationCodes(List.of(seed.industry()))
                .build();

        List<JobRequirement> reqs = new ArrayList<>();
        for (SkillSeed sk : seed.skills()) {
            reqs.add(JobRequirement.builder()
                    .job(job)
                    .skillName(sk.name())
                    .requirementType(sk.type())
                    .minYearsExp(sk.minYears())
                    .build());
        }
        job.setRequirements(reqs);
        return jobRepository.saveAndFlush(job);
    }

    private List<CompanySeed> buildSeeds() {
        return List.of(
                new CompanySeed(
                        "FPT Software (Demo)",
                        "IND_TECH",
                        "1000+",
                        "https://example.test/fpt-software-demo",
                        "Khu Công nghệ cao Hòa Lạc, Thạch Thất, Hà Nội",
                        "024-7300-0001",
                        "Doanh nghiệp phần mềm và chuyển đổi số quy mô lớn, phát triển hệ thống cho khách hàng toàn cầu.",
                        "hr.fptsoftware@example.test",
                        "Nguyễn Minh Anh (HR FPT Software Demo)",
                        List.of(
                                new JobSeed(
                                        "Thực tập sinh Java Backend",
                                        "IND_TECH", "INTERN", "Hà Nội", "INTERNSHIP",
                                        4_000_000L, 6_000_000L, false, 5, JobStatus.PUBLISHED,
                                        "Khu Công nghệ cao Hòa Lạc, Hà Nội",
                                        "Thứ 2 - Thứ 6 (linh hoạt tối thiểu 4 buổi/tuần)",
                                        "Tham gia đội ngũ phát triển dịch vụ backend Java cho nền tảng doanh nghiệp, học hỏi quy trình CI/CD và review code thực tế.",
                                        List.of(
                                                "Phát triển REST API bằng Java và Spring Boot theo hướng dẫn mentor.",
                                                "Viết truy vấn SQL tối ưu và unit test cho các module nghiệp vụ.",
                                                "Tham gia daily standup, code review và sửa lỗi cùng team."
                                        ),
                                        "Sinh viên năm cuối hoặc mới tốt nghiệp CNTT; nắm vững Java Core, OOP và SQL. Ưu tiên biết Spring Boot và PostgreSQL.",
                                        "Trợ cấp thực tập 4-6 triệu/tháng, cơ hội lên nhân viên chính thức sau 3 tháng, mentor 1-1.",
                                        List.of(
                                                new SkillSeed("Java", RequirementType.REQUIRED, 0),
                                                new SkillSeed("SQL & Data Modeling", RequirementType.REQUIRED, 0),
                                                new SkillSeed("Spring Boot", RequirementType.PREFERRED, 0),
                                                new SkillSeed("PostgreSQL", RequirementType.PREFERRED, 0)
                                        )
                                ),
                                new JobSeed(
                                        "Kỹ sư Frontend React",
                                        "IND_TECH", "MID", "Hồ Chí Minh", "HYBRID",
                                        22_000_000L, 35_000_000L, false, 3, JobStatus.PUBLISHED,
                                        "Khu Công nghệ cao TP.HCM (Thủ Đức), Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (Hybrid 3 ngày văn phòng / 2 ngày tại nhà)",
                                        "Xây dựng giao diện web hiệu năng cao với React, TypeScript và hệ thống design system dùng chung.",
                                        List.of(
                                                "Thiết kế và triển khai các luồng giao diện phức tạp bằng React và TypeScript.",
                                                "Tối ưu hiệu năng render, Core Web Vitals và khả năng truy cập (a11y).",
                                                "Phối hợp chặt chẽ với Backend và UI/UX Designer."
                                        ),
                                        "Từ 2 năm kinh nghiệm React và TypeScript; thành thạo Next.js, Tailwind CSS và quản lý state.",
                                        "Lương tháng 13, bảo hiểm sức khỏe cao cấp, hỗ trợ thiết bị làm việc và ngân sách đào tạo.",
                                        List.of(
                                                new SkillSeed("React", RequirementType.REQUIRED, 2),
                                                new SkillSeed("TypeScript", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Next.js", RequirementType.PREFERRED, 1),
                                                new SkillSeed("Tailwind CSS", RequirementType.PREFERRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên QA Automation",
                                        "IND_TECH", "JUNIOR", "Đà Nẵng", "FULL_TIME",
                                        15_000_000L, 24_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Khu đô thị FPT City, Ngũ Hành Sơn, Đà Nẵng",
                                        "Thứ 2 - Thứ 6 (08:30 - 17:30)",
                                        "Thiết kế kịch bản kiểm thử tự động cho ứng dụng web và API, đảm bảo chất lượng phát hành liên tục.",
                                        List.of(
                                                "Viết và bảo trì bộ test tự động E2E và API tích hợp vào pipeline CI/CD.",
                                                "Phân tích nguyên nhân lỗi, phối hợp lập trình viên tái hiện và xác minh bản vá.",
                                                "Đề xuất cải tiến độ phủ kiểm thử tự động."
                                        ),
                                        "1+ năm kinh nghiệm kiểm thử tự động với Java hoặc Python; hiểu biết CI/CD Pipeline và REST API.",
                                        "Thưởng hiệu suất quý, bảo hiểm sức khỏe, phụ cấp ăn trưa và xe đưa đón.",
                                        List.of(
                                                new SkillSeed("Java", RequirementType.REQUIRED, 1),
                                                new SkillSeed("CI/CD Pipeline", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Python", RequirementType.PREFERRED, 0),
                                                new SkillSeed("Docker", RequirementType.PREFERRED, 0)
                                        )
                                ),
                                new JobSeed(
                                        "Kỹ sư DevOps",
                                        "IND_DEVOPS_CLOUD", "SENIOR", "Hà Nội", "REMOTE",
                                        35_000_000L, 55_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Làm việc từ xa (Remote tại Việt Nam)",
                                        "Thứ 2 - Thứ 6 (linh hoạt theo múi giờ GMT+7)",
                                        "Vận hành hạ tầng cloud đa môi trường, tự động hóa triển khai bằng Kubernetes và Infrastructure as Code.",
                                        List.of(
                                                "Thiết kế, triển khai và tối ưu cluster Kubernetes trên AWS.",
                                                "Quản trị hạ tầng bằng Terraform và tự động hóa CI/CD Pipeline.",
                                                "Thiết lập hệ thống giám sát, cảnh báo và ứng phó sự cố 24/7."
                                        ),
                                        "3+ năm kinh nghiệm DevOps/SRE; thành thạo Docker, Kubernetes, CI/CD; ưu tiên AWS và Terraform.",
                                        "Làm việc Remote 100%, thưởng dự án, gói chăm sóc sức khỏe và tài khoản học chứng chỉ Cloud.",
                                        List.of(
                                                new SkillSeed("Docker", RequirementType.REQUIRED, 3),
                                                new SkillSeed("Kubernetes", RequirementType.REQUIRED, 2),
                                                new SkillSeed("CI/CD Pipeline", RequirementType.REQUIRED, 3),
                                                new SkillSeed("Amazon Web Services (AWS)", RequirementType.PREFERRED, 2),
                                                new SkillSeed("Terraform", RequirementType.PREFERRED, 1)
                                        )
                                )
                        )
                ),
                new CompanySeed(
                        "MoMo (Demo)",
                        "IND_FINANCE",
                        "1000+",
                        "https://example.test/momo-demo",
                        "Phú Mỹ Hưng, Quận 7, Hồ Chí Minh",
                        "028-7300-0002",
                        "Nền tảng công nghệ tài chính và ví điện tử phục vụ hàng chục triệu người dùng tại Việt Nam.",
                        "hr.momo@example.test",
                        "Trần Thảo Vy (HR MoMo Demo)",
                        List.of(
                                new JobSeed(
                                        "Chuyên viên Phân tích dữ liệu",
                                        "IND_DATA_AI", "MID", "Hồ Chí Minh", "HYBRID",
                                        25_000_000L, 38_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Tòa nhà Phú Mỹ Hưng, Quận 7, Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (Hybrid)",
                                        "Phân tích hành vi thanh toán, xây dựng dashboard điều hành và đề xuất tối ưu tỷ lệ chuyển đổi sản phẩm.",
                                        List.of(
                                                "Khai thác dữ liệu lớn bằng SQL và Python để tìm insight sản phẩm.",
                                                "Thiết kế bộ chỉ số (KPI/North Star) và báo cáo tự động cho ban sản phẩm.",
                                                "Phối hợp Data Engineering kiểm soát chất lượng dữ liệu."
                                        ),
                                        "2+ năm làm Data Analyst; thành thạo SQL & Data Modeling và Python. Ưu tiên kinh nghiệm Apache Spark.",
                                        "Thưởng KPI, cổ phiếu ưu đãi nội bộ, gói khám sức khỏe định kỳ và pantry miễn phí.",
                                        List.of(
                                                new SkillSeed("SQL & Data Modeling", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Python", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Data Engineering", RequirementType.PREFERRED, 1),
                                                new SkillSeed("Apache Spark", RequirementType.PREFERRED, 0)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Phân tích nghiệp vụ sản phẩm",
                                        "IND_PRODUCT", "MID", "Hồ Chí Minh", "FULL_TIME",
                                        24_000_000L, 36_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Quận 7, Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (09:00 - 18:00)",
                                        "Chuyển hóa bài toán kinh doanh fintech thành tài liệu đặc tả sản phẩm, user story và tiêu chí nghiệm thu.",
                                        List.of(
                                                "Làm việc với Product Manager và đối tác ngân hàng để làm rõ luồng nghiệp vụ.",
                                                "Viết PRD, user flow, API spec và phối hợp Agile & Scrum cùng đội kỹ thuật.",
                                                "Theo dõi kết quả sau phát hành và tối ưu trải nghiệm."
                                        ),
                                        "2+ năm làm Business Analyst cho sản phẩm tài chính hoặc thương mại điện tử; giao tiếp rõ ràng.",
                                        "Lương tháng 13, thưởng thành tích, phụ cấp ăn trưa và gửi xe.",
                                        List.of(
                                                new SkillSeed("Business Analysis", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Product Management", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Agile & Scrum", RequirementType.PREFERRED, 1),
                                                new SkillSeed("SQL & Data Modeling", RequirementType.PREFERRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Vận hành rủi ro",
                                        "IND_FINANCE", "JUNIOR", "Hồ Chí Minh", "FULL_TIME",
                                        16_000_000L, 24_000_000L, false, 3, JobStatus.PUBLISHED,
                                        "Quận 7, Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (xoay ca giám sát theo lịch đội)",
                                        "Giám sát giao dịch bất thường, đánh giá rủi ro gian lận và phối hợp xử lý cảnh báo theo SLA.",
                                        List.of(
                                                "Rà soát cảnh báo giao dịch rủi ro theo bộ quy tắc vận hành.",
                                                "Phân tích mẫu gian lận mới và đề xuất cập nhật rule kiểm soát.",
                                                "Lập báo cáo định kỳ về tỷ lệ gian lận và khiếu nại."
                                        ),
                                        "1+ năm kinh nghiệm vận hành rủi ro, tài chính hoặc đối soát; tư duy phân tích tốt, biết SQL là lợi thế.",
                                        "Phụ cấp ca, thưởng quý, bảo hiểm sức khỏe mở rộng.",
                                        List.of(
                                                new SkillSeed("Financial Analysis", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 1),
                                                new SkillSeed("SQL & Data Modeling", RequirementType.PREFERRED, 0),
                                                new SkillSeed("Communication", RequirementType.PREFERRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Nhân viên Chăm sóc khách hàng",
                                        "IND_CUSTOMER_SERVICE", "ENTRY", "Hà Nội", "FULL_TIME",
                                        10_000_000L, 14_000_000L, false, 5, JobStatus.DRAFT,
                                        "Cầu Giấy, Hà Nội",
                                        "Xoay ca 8 tiếng/ngày (5 ngày/tuần)",
                                        "Tiếp nhận và giải đáp thắc mắc của người dùng ví điện tử qua tổng đài, chat và email đúng SLA.",
                                        List.of(
                                                "Hỗ trợ khách hàng xử lý tra soát giao dịch và xác thực tài khoản.",
                                                "Ghi nhận phản hồi người dùng để chuyển bộ phận kỹ thuật cải thiện.",
                                                "Đảm bảo chỉ số hài lòng CSAT theo mục tiêu tháng."
                                        ),
                                        "Giao tiếp rõ ràng, kiên nhẫn, xử lý tình huống tốt; ưu tiên có kinh nghiệm CSKH fintech.",
                                        "Đào tạo bài bản có lương, thưởng CSAT hàng tháng, đầy đủ BHXH.",
                                        List.of(
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 0),
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 0)
                                        )
                                )
                        )
                ),
                new CompanySeed(
                        "PNJ (Demo)",
                        "IND_RETAIL",
                        "1000+",
                        "https://example.test/pnj-demo",
                        "170E Phan Đăng Lưu, Phú Nhuận, Hồ Chí Minh",
                        "028-7300-0003",
                        "Doanh nghiệp chế tác và bán lẻ trang sức hàng đầu với mạng lưới cửa hàng toàn quốc.",
                        "hr.pnj@example.test",
                        "Lê Hoàng Phúc (HR PNJ Demo)",
                        List.of(
                                new JobSeed(
                                        "Nhân viên Tư vấn bán hàng",
                                        "IND_RETAIL", "ENTRY", "Hồ Chí Minh", "FULL_TIME",
                                        10_000_000L, 18_000_000L, false, 10, JobStatus.PUBLISHED,
                                        "Hệ thống cửa hàng TP.HCM",
                                        "Xoay ca theo lịch trung tâm thương mại (nghỉ 1 ngày/tuần)",
                                        "Tư vấn trang sức theo nhu cầu khách hàng, chăm sóc trải nghiệm tại quầy và đạt chỉ tiêu doanh số.",
                                        List.of(
                                                "Đón tiếp, tư vấn sản phẩm trang sức phù hợp phong cách và ngân sách khách hàng.",
                                                "Trưng bày tủ kệ gọn gàng, kiểm kê hàng hóa đầu và cuối ca.",
                                                "Thực hiện quy trình thanh toán và hậu mãi chuẩn dịch vụ."
                                        ),
                                        "Tác phong chuyên nghiệp, giao tiếp khéo léo, yêu thích ngành bán lẻ cao cấp.",
                                        "Lương cứng + hoa hồng doanh số hấp dẫn, đồng phục, bảo hiểm đầy đủ.",
                                        List.of(
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 0),
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 0)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Visual Merchandising",
                                        "IND_DESIGN", "JUNIOR", "Hà Nội", "FULL_TIME",
                                        14_000_000L, 20_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Đống Đa, Hà Nội",
                                        "Thứ 2 - Thứ 6 (08:30 - 17:30)",
                                        "Thiết kế và triển khai không gian trưng bày cửa hàng theo chiến dịch bộ sưu tập mới.",
                                        List.of(
                                                "Lên concept trưng bày tủ kính, ánh sáng và POSM tại hệ thống cửa hàng miền Bắc.",
                                                "Phối hợp bộ phận Marketing triển khai chiến dịch ra mắt sản phẩm.",
                                                "Đo lường hiệu quả thu hút khách tại điểm bán."
                                        ),
                                        "1+ năm kinh nghiệm Visual Merchandising hoặc thiết kế trưng bày bán lẻ; gu thẩm mỹ tốt.",
                                        "Thưởng chiến dịch, phụ cấp đi lại giữa các cửa hàng, chế độ phúc lợi toàn diện.",
                                        List.of(
                                                new SkillSeed("UI/UX Design", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Figma", RequirementType.PREFERRED, 0),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Kế toán tổng hợp",
                                        "IND_ACCOUNTING", "MID", "Hồ Chí Minh", "FULL_TIME",
                                        18_000_000L, 26_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Phú Nhuận, Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (08:30 - 17:30)",
                                        "Tổng hợp số liệu kế toán, lập báo cáo tài chính định kỳ và phối hợp kiểm toán.",
                                        List.of(
                                                "Kiểm tra, đối chiếu chứng từ doanh thu, chi phí và tồn kho toàn hệ thống.",
                                                "Lập báo cáo tài chính tháng/quý/năm và kê khai thuế đúng hạn.",
                                                "Phối hợp kiểm toán nội bộ và kiểm toán độc lập."
                                        ),
                                        "Từ 2 năm kinh nghiệm kế toán tổng hợp; nắm vững chuẩn mực kế toán Việt Nam và phần mềm ERP.",
                                        "Thưởng cuối năm, bảo hiểm sức khỏe, hỗ trợ cơm trưa và du lịch công ty.",
                                        List.of(
                                                new SkillSeed("Corporate Accounting", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Financial Analysis", RequirementType.REQUIRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Marketing thương hiệu",
                                        "IND_MARKETING", "MID", "Đà Nẵng", "FULL_TIME",
                                        0L, 0L, true, 1, JobStatus.CLOSED,
                                        "Hải Châu, Đà Nẵng",
                                        "Thứ 2 - Thứ 6 (08:30 - 17:30)",
                                        "Hoạch định và triển khai hoạt động truyền thông thương hiệu tại khu vực miền Trung.",
                                        List.of(
                                                "Lập kế hoạch truyền thông cho các bộ sưu tập theo mùa.",
                                                "Quản lý đối tác truyền thông, sự kiện và đo lường ROI chiến dịch.",
                                                "Phối hợp đội ngũ Digital Marketing tăng nhận diện thương hiệu."
                                        ),
                                        "2+ năm kinh nghiệm Brand Marketing trong ngành bán lẻ hoặc FMCG.",
                                        "Mức lương thỏa thuận theo năng lực, thưởng KPI và chế độ phúc lợi doanh nghiệp lớn.",
                                        List.of(
                                                new SkillSeed("Digital Marketing", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Search Engine Optimization (SEO)", RequirementType.PREFERRED, 1)
                                        )
                                )
                        )
                ),
                new CompanySeed(
                        "Highlands Coffee (Demo)",
                        "IND_HOSPITALITY",
                        "1000+",
                        "https://example.test/highlands-demo",
                        "Quận 1, Hồ Chí Minh",
                        "028-7300-0004",
                        "Chuỗi quán cà phê và dịch vụ F&B quy mô toàn quốc với quy trình vận hành chuẩn hóa.",
                        "hr.highlands@example.test",
                        "Phạm Gia Hân (HR Highlands Demo)",
                        List.of(
                                new JobSeed(
                                        "Nhân viên Pha chế bán thời gian",
                                        "IND_HOSPITALITY", "ENTRY", "Hồ Chí Minh", "PART_TIME",
                                        4_000_000L, 7_000_000L, false, 15, JobStatus.PUBLISHED,
                                        "Các cửa hàng khu vực Quận 1, Quận 3, Bình Thạnh - TP.HCM",
                                        "Đăng ký linh hoạt ca sáng (07:00-12:00), ca chiều (12:00-17:00) hoặc ca tối (17:00-22:00), tối thiểu 4 ca/tuần",
                                        "Pha chế đồ uống theo đúng công thức chuẩn và phục vụ khách hàng nhanh chóng, thân thiện tại quầy.",
                                        List.of(
                                                "Thực hiện pha chế cà phê, trà và đồ uống đá xay đúng định lượng SOP.",
                                                "Nhận order, thu ngân và giữ khu vực quầy bar sạch sẽ theo chuẩn vệ sinh an toàn thực phẩm.",
                                                "Sẵn sàng hỗ trợ xoay ca cuối tuần và ngày lễ theo lịch cửa hàng."
                                        ),
                                        "Đáp ứng tối thiểu 4 ca/tuần (linh hoạt sinh viên), tuân thủ quy trình phục vụ và vệ sinh an toàn thực phẩm.",
                                        "Lương theo giờ cạnh tranh, thưởng doanh số cửa hàng, đào tạo kỹ năng pha chế miễn phí.",
                                        List.of(
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 0),
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 0)
                                        )
                                ),
                                new JobSeed(
                                        "Giám sát ca cửa hàng",
                                        "IND_HOSPITALITY", "JUNIOR", "Hà Nội", "FULL_TIME",
                                        11_000_000L, 15_000_000L, false, 4, JobStatus.PUBLISHED,
                                        "Các cửa hàng khu vực Hoàn Kiếm, Cầu Giấy - Hà Nội",
                                        "Xoay ca 8 tiếng/ngày (6 ngày/tuần)",
                                        "Điều phối nhân sự trong ca, kiểm soát chất lượng đồ uống và xử lý tình huống phát sinh tại cửa hàng.",
                                        List.of(
                                                "Phân công vị trí, giám sát tuân thủ SOP và chất lượng phục vụ trong ca.",
                                                "Kiểm tra nguyên vật liệu đầu ca, chốt sổ và bàn giao doanh thu cuối ca.",
                                                "Hướng dẫn nhân viên mới và xử lý phản hồi khách hàng tại điểm bán."
                                        ),
                                        "Từ 1 năm kinh nghiệm giám sát ca F&B hoặc bán lẻ; kỹ năng điều phối nhóm và xử lý tình huống tốt.",
                                        "Thưởng KPI cửa hàng, phụ cấp ăn ca, cơ hội thăng tiến lên Cửa hàng trưởng.",
                                        List.of(
                                                new SkillSeed("Team Leadership", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Đào tạo vận hành",
                                        "IND_EDUCATION", "MID", "Đà Nẵng", "FULL_TIME",
                                        16_000_000L, 22_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Thanh Khê, Đà Nẵng (di chuyển hỗ trợ các cửa hàng miền Trung)",
                                        "Thứ 2 - Thứ 6 (08:30 - 17:30)",
                                        "Tổ chức đào tạo quy trình vận hành chuẩn, kỹ năng pha chế và quản lý ca cho hệ thống cửa hàng khu vực.",
                                        List.of(
                                                "Giảng dạy và đánh giá tay nghề nhân viên mới, giám sát ca theo bộ tiêu chuẩn.",
                                                "Cập nhật tài liệu SOP khi ra mắt thức uống hoặc quy trình mới.",
                                                "Kiểm tra thực tế tại cửa hàng và đề xuất kế hoạch huấn luyện bổ sung."
                                        ),
                                        "2+ năm kinh nghiệm đào tạo vận hành trong chuỗi F&B hoặc bán lẻ; kỹ năng sư phạm tốt.",
                                        "Phụ cấp công tác, thưởng quý, bảo hiểm sức khỏe đầy đủ.",
                                        List.of(
                                                new SkillSeed("Team Leadership", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 2)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Marketing địa phương",
                                        "IND_MARKETING", "JUNIOR", "Hồ Chí Minh", "HYBRID",
                                        14_000_000L, 20_000_000L, false, 2, JobStatus.PUBLISHED,
                                        "Quận 1, Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (Hybrid)",
                                        "Triển khai hoạt động kích hoạt điểm bán (local store marketing) cho các cửa hàng mới và cụm cửa hàng trọng điểm.",
                                        List.of(
                                                "Lập kế hoạch khai trương cửa hàng mới và chương trình khuyến mãi khu vực.",
                                                "Phối hợp đối tác giao hàng và cộng đồng địa phương tăng lưu lượng khách.",
                                                "Theo dõi doanh số chiến dịch và tối ưu ngân sách."
                                        ),
                                        "1+ năm kinh nghiệm Trade/Local Marketing; ưu tiên hiểu ngành F&B.",
                                        "Thưởng hiệu quả chiến dịch, phụ cấp di chuyển và phúc lợi nhân viên.",
                                        List.of(
                                                new SkillSeed("Digital Marketing", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 1)
                                        )
                                )
                        )
                ),
                new CompanySeed(
                        "GHN (Demo)",
                        "IND_LOGISTICS",
                        "1000+",
                        "https://example.test/ghn-demo",
                        "Quận Tân Bình, Hồ Chí Minh",
                        "028-7300-0005",
                        "Đơn vị giao nhận và vận hành kho bãi thương mại điện tử với mạng lưới bưu cục trên 63 tỉnh thành.",
                        "hr.ghn@example.test",
                        "Đặng Quốc Bảo (HR GHN Demo)",
                        List.of(
                                new JobSeed(
                                        "Điều phối viên giao nhận",
                                        "IND_LOGISTICS", "ENTRY", "Hà Nội", "FULL_TIME",
                                        10_000_000L, 15_000_000L, false, 8, JobStatus.PUBLISHED,
                                        "Bưu cục Long Biên & Hoàng Mai, Hà Nội",
                                        "Xoay ca linh hoạt (6 ngày/tuần)",
                                        "Điều phối tuyến giao nhận hàng hóa cho đội ngũ tài xế theo khu vực, đảm bảo tỷ lệ giao thành công đúng hạn.",
                                        List.of(
                                                "Phân tuyến đơn hàng đầu ca trên hệ thống quản lý vận tải.",
                                                "Theo dõi tiến độ giao nhận, xử lý kịp thời các đơn giao trễ hoặc hoàn hàng.",
                                                "Đối soát tiền thu hộ (COD) cuối ngày với tài xế."
                                        ),
                                        "Thành thạo tin học văn phòng, chịu được áp lực cao điểm, tư duy sắp xếp tuyến đường tốt.",
                                        "Thưởng năng suất tháng, phụ cấp ăn trưa và bảo hiểm đầy đủ.",
                                        List.of(
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 0),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 0)
                                        )
                                ),
                                new JobSeed(
                                        "Giám sát kho",
                                        "IND_LOGISTICS", "JUNIOR", "Hồ Chí Minh", "FULL_TIME",
                                        14_000_000L, 20_000_000L, false, 3, JobStatus.PUBLISHED,
                                        "Kho trung chuyển Bình Tân, Hồ Chí Minh",
                                        "Xoay ca 8 tiếng (ca ngày hoặc ca đêm theo lịch kho)",
                                        "Quản lý vận hành xuất nhập, phân loại hàng hóa, kiểm kê định kỳ và điều phối nhân sự ca trong kho trung chuyển.",
                                        List.of(
                                                "Điều phối nhân sự phân loại, xếp dỡ và đảm bảo năng suất xử lý đơn theo khung giờ cắt hàng.",
                                                "Tổ chức kiểm kê định kỳ, đối chiếu số liệu hệ thống và xử lý sai lệch tồn kho.",
                                                "Giám sát an toàn lao động, 5S và bàn giao ca rõ ràng."
                                        ),
                                        "Từ 1 năm kinh nghiệm giám sát kho hoặc logistics; thành thạo quy trình kiểm kê, điều phối ca và xử lý sai lệch tồn kho.",
                                        "Phụ cấp ca đêm, thưởng hiệu suất KPI kho, bảo hiểm tai nạn và sức khỏe.",
                                        List.of(
                                                new SkillSeed("Team Leadership", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Problem Solving", RequirementType.REQUIRED, 1),
                                                new SkillSeed("Communication", RequirementType.PREFERRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Kinh doanh B2B",
                                        "IND_SALES", "MID", "Đà Nẵng", "FULL_TIME",
                                        18_000_000L, 30_000_000L, false, 4, JobStatus.PUBLISHED,
                                        "Cẩm Lệ, Đà Nẵng",
                                        "Thứ 2 - Thứ 6 (08:30 - 17:30)",
                                        "Tìm kiếm, đàm phán và phát triển khách hàng doanh nghiệp thương mại điện tử sử dụng dịch vụ vận chuyển & kho vận.",
                                        List.of(
                                                "Xây dựng pipeline khách hàng B2B, tư vấn giải pháp vận chuyển tối ưu chi phí.",
                                                "Đàm phán hợp đồng, theo dõi sản lượng tháng và chăm sóc khách hàng trọng điểm.",
                                                "Phối hợp đội vận hành đảm bảo SLA cho khách hàng lớn."
                                        ),
                                        "2+ năm kinh nghiệm B2B Sales (ưu tiên logistics, SaaS hoặc thương mại điện tử); kỹ năng đàm phán tốt.",
                                        "Lương cứng + hoa hồng không giới hạn theo sản lượng, phụ cấp công tác.",
                                        List.of(
                                                new SkillSeed("B2B Sales", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Communication", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Problem Solving", RequirementType.PREFERRED, 1)
                                        )
                                ),
                                new JobSeed(
                                        "Chuyên viên Phân tích vận hành logistics",
                                        "IND_BIZ_OPS", "MID", "Hồ Chí Minh", "HYBRID",
                                        0L, 0L, true, 2, JobStatus.PUBLISHED,
                                        "Tân Bình, Hồ Chí Minh",
                                        "Thứ 2 - Thứ 6 (Hybrid)",
                                        "Phân tích dữ liệu mạng lưới trung chuyển, tối ưu chi phí trên mỗi đơn hàng và thời gian toàn trình.",
                                        List.of(
                                                "Xây dựng báo cáo hiệu suất tuyến vận tải, tỷ lệ giao đúng hạn và chi phí kho.",
                                                "Dùng SQL và Python mô phỏng phương án tối ưu phân luồng hàng hóa.",
                                                "Đề xuất cải tiến quy trình vận hành cùng ban điều hành."
                                        ),
                                        "2+ năm phân tích vận hành hoặc dữ liệu; thành thạo SQL & Data Modeling và Business Analysis.",
                                        "Lương thỏa thuận theo năng lực, thưởng dự án tối ưu chi phí và bảo hiểm cao cấp.",
                                        List.of(
                                                new SkillSeed("SQL & Data Modeling", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Business Analysis", RequirementType.REQUIRED, 2),
                                                new SkillSeed("Python", RequirementType.PREFERRED, 1),
                                                new SkillSeed("Problem Solving", RequirementType.PREFERRED, 1)
                                        )
                                )
                        )
                )
        );
    }

    private record SkillSeed(String name, RequirementType type, int minYears) {}

    private record JobSeed(
            String title,
            String industry,
            String seniority,
            String location,
            String employmentType,
            long minSalary,
            long maxSalary,
            boolean negotiable,
            int vacancies,
            JobStatus status,
            String workAddress,
            String workingTime,
            String summary,
            List<String> responsibilities,
            String requirementsText,
            String benefitsText,
            List<SkillSeed> skills
    ) {}

    private record CompanySeed(
            String companyName,
            String industry,
            String size,
            String website,
            String address,
            String phone,
            String description,
            String hrEmail,
            String hrFullName,
            List<JobSeed> jobs
    ) {}
}
