package com.platform.recruitment.auth;
import com.platform.recruitment.email.SmtpEmailService;
import org.junit.jupiter.api.Test;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;
import org.mockito.ArgumentCaptor;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class SmtpEmailServiceTest {
    @Test void verificationAndPasswordResetActuallyDispatchThroughMailSender() throws Exception {
        JavaMailSender sender=mock(JavaMailSender.class); SmtpEmailService service=new SmtpEmailService(sender);
        when(sender.createMimeMessage()).thenAnswer(call->new org.springframework.mail.javamail.JavaMailSenderImpl().createMimeMessage());
        ReflectionTestUtils.setField(service,"frontend","https://midcv.example.invalid"); ReflectionTestUtils.setField(service,"from","noreply@example.invalid");
        service.sendVerificationEmail("person@example.invalid","verification-fixture"); service.sendPasswordResetEmail("person@example.invalid","reset-fixture");
        ArgumentCaptor<jakarta.mail.internet.MimeMessage> verification=ArgumentCaptor.forClass(jakarta.mail.internet.MimeMessage.class);
        verify(sender).send(verification.capture());
        String content=textParts(verification.getValue());
        assertTrue(content.contains("/verify-email?token=verification-fixture"));
        assertTrue(content.contains("<html lang=\"vi\">"));
        assertEquals("person@example.invalid",verification.getValue().getAllRecipients()[0].toString());
        ArgumentCaptor<SimpleMailMessage> reset=ArgumentCaptor.forClass(SimpleMailMessage.class);verify(sender).send(reset.capture());
        assertTrue(reset.getValue().getText().contains("/reset-password?token=reset-fixture"));
        assertNull(service.getLastSentTokenForDev("person@example.invalid"));
    }
    private static String textParts(jakarta.mail.Part part) throws Exception {
        Object content=part.getContent();
        if(content instanceof String text)return text;
        if(content instanceof jakarta.mail.Multipart parts) {
            StringBuilder text=new StringBuilder();
            for(int i=0;i<parts.getCount();i++)text.append(textParts(parts.getBodyPart(i)));
            return text.toString();
        }
        return "";
    }
}
