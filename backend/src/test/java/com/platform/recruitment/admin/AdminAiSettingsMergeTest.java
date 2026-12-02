package com.platform.recruitment.admin;

import com.platform.recruitment.ai.AiClient;
import com.platform.recruitment.admin.service.AdminAuditLogService;
import com.platform.recruitment.event.Events;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AdminAiSettingsMergeTest {
    @Test void providerSettingsKeepMaskedKeyAndStableAuditTarget() {
        var client=mock(AiClient.class);var audit=mock(AdminAuditLogService.class);
        var controller=new AdminController(client,mock(Events.class));
        ReflectionTestUtils.setField(controller,"audit",audit);
        var previous=new AiClient.SystemAiSettings(AiClient.PROVIDER,"https://provider.example/v1","fixture-secret","old-model",AiClient.PROVIDER,"embedding-model");
        var saved=new AiClient.SystemAiSettings(AiClient.PROVIDER,previous.cloudBaseUrl(),previous.cloudApiKey(),"new-model",AiClient.PROVIDER,"embedding-model");
        when(client.getSettings()).thenReturn(previous,saved);
        var admin=User.builder().role(Role.ADMIN).build();admin.setId(UUID.randomUUID());
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(admin,null,java.util.List.of()));
        try {
            var response=controller.updateSettings(Map.of("provider",AiClient.PROVIDER,"cloudModel","new-model"));
            verify(client).updateSettings(previous.cloudBaseUrl(),previous.cloudApiKey(),"new-model");
            verify(audit).log(eq(admin),eq("AI_SETTINGS_UPDATED"),eq("AI_SETTINGS"),
                eq(UUID.nameUUIDFromBytes("system_ai_settings:current".getBytes(StandardCharsets.UTF_8))),
                eq(AiClient.PROVIDER+":old-model"),eq(AiClient.PROVIDER+":new-model"),anyString(),isNull(),nullable(String.class));
            assertEquals("***",response.get("cloudApiKeyMasked"));
            assertEquals("new-model",response.get("cloudModel"));
            assertFalse(response.toString().contains(previous.cloudApiKey()));
        } finally {SecurityContextHolder.clearContext();}
    }
}
