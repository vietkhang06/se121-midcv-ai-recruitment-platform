package com.platform.recruitment.email;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

@Service
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.email-mode", havingValue = "SMTP")
public class SmtpEmailService implements EmailService {
    private final JavaMailSender sender;
    @Value("${app.frontend-url:http://localhost:3000}") private String frontend;
    @Value("${app.mail-from:noreply@midcv.local}") private String from;

    @Override
    public void sendVerificationEmail(String recipient, String token) {
        String verifyUrl = buildActionUrl("/verify-email", token);
        String subject = "Xác thực địa chỉ email của bạn trên MidCV";

        String plainText = String.join("\n",
                "Xin chào,",
                "",
                "Bạn vừa đăng ký hoặc yêu cầu xác thực địa chỉ email cho tài khoản trên MidCV.",
                "Vui lòng mở liên kết dưới đây trong vòng 24 giờ để hoàn tất xác thực email:",
                verifyUrl,
                "",
                "Nếu bạn không yêu cầu tạo tài khoản, bạn có thể bỏ qua email này.",
                "",
                "Trân trọng,",
                "MidCV"
        );

        String escapedUrl = HtmlUtils.htmlEscape(verifyUrl);
        String htmlBody = """
                <!DOCTYPE html>
                <html lang="vi">
                <head>
                  <meta charset="UTF-8" />
                  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                  <title>Xác thực địa chỉ email của bạn trên MidCV</title>
                </head>
                <body style="margin:0;padding:0;background-color:#F6F9FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1E293B;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background-color:#F6F9FC;padding:24px 12px;">
                    <tr>
                      <td align="center">
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #D9E4F0;border-radius:12px;overflow:hidden;">
                          <tr>
                            <td style="padding:24px 24px 16px 24px;border-bottom:1px solid #E2E8F0;">
                              <span style="font-size:20px;font-weight:800;letter-spacing:-0.03em;color:#102A43;">mid<span style="color:#1D4ED8;">CV</span></span>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:24px;">
                              <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.35;color:#102A43;">Xác thực địa chỉ email của bạn</h1>
                              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#1E293B;">
                                Cảm ơn bạn đã đăng ký tài khoản trên MidCV. Vui lòng xác nhận địa chỉ email này để kích hoạt tài khoản và sử dụng đầy đủ các tính năng tìm việc, quản lý CV và ứng tuyển.
                              </p>
                              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                                <tr>
                                  <td align="center" style="border-radius:10px;background-color:#1D4ED8;">
                                    <a href="%s" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;">
                                      Xác thực email
                                    </a>
                                  </td>
                                </tr>
                              </table>
                              <p style="margin:0 0 8px 0;font-size:13px;line-height:1.5;color:#52647A;">
                                Liên kết này có hiệu lực trong <strong>24 giờ</strong>. Nếu nút phía trên không mở được, bạn hãy sao chép và dán đường dẫn sau vào trình duyệt:
                              </p>
                              <p style="margin:0 0 20px 0;padding:10px 12px;background-color:#F6F9FC;border:1px solid #D9E4F0;border-radius:8px;font-size:12px;line-height:1.5;word-break:break-all;color:#1D4ED8;">
                                <a href="%s" target="_blank" rel="noopener noreferrer" style="color:#1D4ED8;text-decoration:underline;">%s</a>
                              </p>
                              <p style="margin:0;font-size:13px;line-height:1.5;color:#52647A;border-top:1px solid #E2E8F0;padding-top:16px;">
                                Nếu bạn không yêu cầu tạo tài khoản, bạn có thể bỏ qua email này.
                              </p>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(escapedUrl, escapedUrl, escapedUrl);

        try {
            MimeMessage mimeMessage = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, StandardCharsets.UTF_8.name());
            helper.setFrom(from);
            helper.setTo(recipient);
            helper.setSubject(subject);
            helper.setText(plainText, htmlBody);
            sender.send(mimeMessage);
        } catch (MessagingException ex) {
            throw new MailSendException("Could not build verification email", ex);
        }
    }

    @Override
    public void sendPasswordResetEmail(String recipient, String token) {
        send(recipient, "MidCV - Đặt lại mật khẩu", "Đặt lại mật khẩu trong 30 phút. Nếu không yêu cầu, hãy bỏ qua thư này: ", "/reset-password", token);
    }

    private String buildActionUrl(String path, String token) {
        return frontend.replaceAll("/+$", "") + path + "?token=" + URLEncoder.encode(token, StandardCharsets.UTF_8);
    }

    private void send(String recipient, String subject, String text, String path, String token) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(recipient);
        message.setSubject(subject);
        message.setText(text + buildActionUrl(path, token));
        sender.send(message);
    }

    @Override
    public String getLastSentTokenForDev(String recipient) {
        return null;
    }
}
