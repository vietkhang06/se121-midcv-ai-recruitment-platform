package com.platform.recruitment.auth;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.taxonomy.TaxonomyController;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Centralized authentication, registration, and profile input validation.
 */
public final class InputSecurityValidator {

    private static final int MIN_NAME_CHARS = 2;
    private static final int MAX_NAME_CHARS = 100;
    private static final int MAX_EMAIL_CHARS = 255;
    private static final int MIN_AGE = 16;
    private static final int MAX_AGE = 100;
    private static final int MAX_INDUSTRIES = 3;
    public static final int MIN_NEW_PASSWORD_CHARS = 15;
    public static final int MAX_NEW_PASSWORD_CHARS = 256;

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
    );

    private static final Pattern GITHUB_USERNAME_PATTERN = Pattern.compile(
            "^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$"
    );

    private static final Set<String> COMMON_WEAK_PASSWORDS = Set.of(
            "password", "password123", "password123456", "123456789012345",
            "qwertyuiopasdfg", "admin1234567890", "letmein12345678",
            "welcome12345678", "iloveyou1234567", "midcv1234567890",
            "aaaaaaaaaaaaaaaa", "111111111111111", "000000000000000"
    );

    private static final Set<String> VALID_INDUSTRY_VALUES = buildValidIndustries();

    private InputSecurityValidator() {}

    private static Set<String> buildValidIndustries() {
        Set<String> valid = new LinkedHashSet<>();
        valid.add("technology");
        for (Map<String, String> item : TaxonomyController.INDUSTRY_CATALOG) {
            for (String key : List.of("id", "canonicalName", "vi", "en")) {
                String v = item.get(key);
                if (v != null && !v.isBlank()) {
                    valid.add(Normalizer.normalize(v.trim(), Normalizer.Form.NFC).toLowerCase(Locale.ROOT));
                }
            }
        }
        return Set.copyOf(valid);
    }

    public static String normalizeAndValidateEmail(String rawEmail) {
        if (rawEmail == null) {
            throw validation("Vui lòng nhập email.");
        }
        String normalized = Normalizer.normalize(rawEmail.trim(), Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
        if (normalized.isEmpty() || normalized.length() > MAX_EMAIL_CHARS || !EMAIL_PATTERN.matcher(normalized).matches()) {
            throw validation("Định dạng email không hợp lệ.");
        }
        return normalized;
    }

    public static String normalizeAndValidateFullName(String rawName) {
        if (rawName == null) {
            throw validation("Vui lòng nhập họ và tên.");
        }
        String nfc = Normalizer.normalize(rawName, Normalizer.Form.NFC);
        // Reject control characters before collapsing whitespace
        for (int i = 0; i < nfc.length(); ) {
            int cp = nfc.codePointAt(i);
            if (Character.isISOControl(cp) && cp != ' ') {
                throw validation("Họ và tên chứa ký tự điều khiển không hợp lệ.");
            }
            i += Character.charCount(cp);
        }
        String collapsed = nfc.trim().replaceAll("\\s+", " ");
        int cpCount = collapsed.codePointCount(0, collapsed.length());
        if (cpCount < MIN_NAME_CHARS || cpCount > MAX_NAME_CHARS) {
            throw validation("Họ và tên phải có từ 2 đến 100 ký tự.");
        }
        boolean hasLetter = false;
        for (int i = 0; i < collapsed.length(); ) {
            int cp = collapsed.codePointAt(i);
            int type = Character.getType(cp);
            if (Character.isLetter(cp)) {
                hasLetter = true;
            } else if (type == Character.NON_SPACING_MARK
                    || type == Character.COMBINING_SPACING_MARK
                    || type == Character.ENCLOSING_MARK
                    || cp == ' '
                    || cp == '-'
                    || cp == '\''
                    || cp == '\u2019') {
                // Allowed mark or name separator
            } else {
                throw validation("Họ và tên chỉ được chứa chữ cái, khoảng trắng, dấu gạch ngang hoặc dấu nháy đơn.");
            }
            i += Character.charCount(cp);
        }
        if (!hasLetter) {
            throw validation("Họ và tên phải chứa ít nhất một chữ cái.");
        }
        return collapsed;
    }

    public static Integer validateAge(Integer age) {
        if (age == null) {
            return null;
        }
        if (age < MIN_AGE || age > MAX_AGE) {
            throw validation("Tuổi phải nằm trong khoảng từ 16 đến 100.");
        }
        return age;
    }

    public static List<String> normalizeAndValidateIndustries(String singleIndustry, List<String> industries) {
        List<String> rawList = new ArrayList<>();
        if (industries != null && !industries.isEmpty()) {
            rawList.addAll(industries);
        } else if (singleIndustry != null && !singleIndustry.isBlank()) {
            rawList.add(singleIndustry);
        }
        if (rawList.isEmpty()) {
            return List.of();
        }
        List<String> cleaned = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (String item : rawList) {
            if (item == null || item.isBlank()) {
                throw validation("Ngành nghề mục tiêu không được để trống.");
            }
            String trimmed = Normalizer.normalize(item.trim(), Normalizer.Form.NFC);
            String lower = trimmed.toLowerCase(Locale.ROOT);
            if (!VALID_INDUSTRY_VALUES.contains(lower)) {
                throw validation("Ngành nghề mục tiêu không thuộc danh mục hợp lệ của hệ thống: " + trimmed);
            }
            if (!seen.add(lower)) {
                throw validation("Không được chọn trùng lặp ngành nghề mục tiêu.");
            }
            cleaned.add(trimmed);
        }
        if (cleaned.size() > MAX_INDUSTRIES) {
            throw validation("Chỉ được chọn tối đa 3 ngành nghề mục tiêu.");
        }
        return cleaned;
    }

    public static void validateNewPassword(String password, String email, String fullName) {
        if (password == null) {
            throw validation("Vui lòng nhập mật khẩu.");
        }
        for (int i = 0; i < password.length(); ) {
            int cp = password.codePointAt(i);
            if (Character.isISOControl(cp)) {
                throw validation("Mật khẩu chứa ký tự điều khiển không hợp lệ.");
            }
            i += Character.charCount(cp);
        }
        int cpLen = password.codePointCount(0, password.length());
        if (cpLen < MIN_NEW_PASSWORD_CHARS) {
            throw validation("Mật khẩu mới phải có ít nhất 15 ký tự.");
        }
        if (cpLen > MAX_NEW_PASSWORD_CHARS) {
            throw validation("Mật khẩu không được vượt quá 256 ký tự.");
        }
        String lower = password.toLowerCase(Locale.ROOT);
        String compact = lower.replaceAll("\\s+", "");
        if (COMMON_WEAK_PASSWORDS.contains(lower) || COMMON_WEAK_PASSWORDS.contains(compact)) {
            throw validation("Mật khẩu quá phổ biến hoặc dễ đoán. Vui lòng chọn mật khẩu khác.");
        }
        // Reject single repeated character passwords (e.g., "aaaaaaaaaaaaaaa")
        if (password.codePoints().distinct().count() < 3) {
            throw validation("Mật khẩu quá đơn giản. Vui lòng sử dụng nhiều ký tự khác nhau.");
        }
        if (email != null && !email.isBlank()) {
            int at = email.indexOf('@');
            String local = (at > 0 ? email.substring(0, at) : email).toLowerCase(Locale.ROOT).trim();
            if (local.length() >= 4 && lower.contains(local)) {
                throw validation("Mật khẩu không được chứa tên tài khoản email của bạn.");
            }
        }
        if (fullName != null && fullName.trim().length() >= 4) {
            String normalizedName = fullName.trim().toLowerCase(Locale.ROOT);
            if (lower.contains(normalizedName)) {
                throw validation("Mật khẩu không được chứa họ tên của bạn.");
            }
        }
    }

    public static String sanitizeGithubUrlOrHandle(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        String handle = trimmed;
        if (trimmed.startsWith("https://github.com/")) {
            handle = trimmed.substring("https://github.com/".length());
            int slash = handle.indexOf('/');
            if (slash >= 0) handle = handle.substring(0, slash);
        } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            throw validation("Liên kết GitHub phải sử dụng https://github.com/<username>.");
        }
        if (!GITHUB_USERNAME_PATTERN.matcher(handle).matches()) {
            throw validation("GitHub username không hợp lệ.");
        }
        return "https://github.com/" + handle;
    }

    private static CustomException validation(String message) {
        return new CustomException(ErrorCode.VALIDATION_ERROR, message);
    }
}
