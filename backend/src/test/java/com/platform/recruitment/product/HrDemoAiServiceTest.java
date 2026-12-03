package com.platform.recruitment.product;

import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyOperationalStatus;
import com.platform.recruitment.company.CompanyVerification;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class HrDemoAiServiceTest {

  private static final UUID DEMO_COMPANY_ID = UUID.fromString("1f9a5644-2e38-4dc6-8b37-09fb810abd24");
  private static final UUID OTHER_COMPANY_ID = UUID.fromString("c9718c44-931a-4543-b208-89522c5c08a5");

  @Test
  void disabledByDefaultAndDisabledInProduction() {
    JdbcTemplate jdbc = Mockito.mock(JdbcTemplate.class);
    MockEnvironment dev = new MockEnvironment().withProperty("x", "y");
    dev.setActiveProfiles("dev");

    HrDemoAiService offByDefault = new HrDemoAiService(
        jdbc, dev, false, DEMO_COMPANY_ID.toString(), "hr.fptsoftware@example.test", 10000, "MID_MAX");
    assertFalse(offByDefault.isActive());

    MockEnvironment prod = new MockEnvironment();
    prod.setActiveProfiles("prod");
    HrDemoAiService prodBlocked = new HrDemoAiService(
        jdbc, prod, true, DEMO_COMPANY_ID.toString(), "hr.fptsoftware@example.test", 10000, "MID_MAX");
    assertFalse(prodBlocked.isActive());
  }

  @Test
  void scopesProOverrideStrictlyToVerifiedDemoCompany() {
    JdbcTemplate jdbc = Mockito.mock(JdbcTemplate.class);
    when(jdbc.queryForList(contains("FROM recruiter_profiles"), eq(UUID.class), eq(DEMO_COMPANY_ID), anyString()))
        .thenReturn(List.of(UUID.randomUUID()));

    MockEnvironment dev = new MockEnvironment();
    dev.setActiveProfiles("dev");
    HrDemoAiService demo = new HrDemoAiService(
        jdbc, dev, true, DEMO_COMPANY_ID.toString(), "hr.fptsoftware@example.test", 10000, "MID_MAX");

    RecruiterFeatureAccess access = new RecruiterFeatureAccess(dev, false);
    access.setHrDemoAi(demo);

    Company fpt = Company.builder()
        .name("FPT Software (Demo)")
        .verificationStatus(CompanyVerification.VERIFIED)
        .operationalStatus(CompanyOperationalStatus.ACTIVE)
        .recruiterPlan("STANDARD")
        .build();
    fpt.setId(DEMO_COMPANY_ID);
    Company ghn = Company.builder()
        .name("GHN (Demo)")
        .verificationStatus(CompanyVerification.VERIFIED)
        .operationalStatus(CompanyOperationalStatus.ACTIVE)
        .recruiterPlan("STANDARD")
        .build();
    ghn.setId(OTHER_COMPANY_ID);

    assertTrue(demo.isDemoCompany(fpt));
    assertTrue(access.hasProFeatures(fpt));
    assertTrue(access.isDevelopmentOverride(fpt));

    assertFalse(demo.isDemoCompany(ghn));
    assertFalse(access.hasProFeatures(ghn));
    assertFalse(access.isDevelopmentOverride(ghn));
  }
}
