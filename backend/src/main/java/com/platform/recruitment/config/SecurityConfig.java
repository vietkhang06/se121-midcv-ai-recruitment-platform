package com.platform.recruitment.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.platform.recruitment.common.ApiResponse;
import com.platform.recruitment.common.ErrorCode;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    /** Comma-separated exact browser origins. Never use "*" with credentialed CORS. */
    @Value("${app.security.cors.allowed-origins:http://localhost:3000,http://127.0.0.1:3000}")
    private String corsAllowedOrigins;

    @Bean
    public PasswordEncoder passwordEncoder() {
        BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder(10);
        return new PasswordEncoder() {
            private static final String SHA256_BCRYPT_PREFIX = "{sha256-bcrypt}";

            private String sha256Base64(CharSequence rawPassword) {
                try {
                    byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                            .digest(rawPassword.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    return java.util.Base64.getEncoder().encodeToString(digest);
                } catch (java.security.NoSuchAlgorithmException e) {
                    throw new IllegalStateException("SHA-256 unavailable", e);
                }
            }

            @Override
            public String encode(CharSequence rawPassword) {
                return SHA256_BCRYPT_PREFIX + bcrypt.encode(sha256Base64(rawPassword));
            }

            @Override
            public boolean matches(CharSequence rawPassword, String encodedPassword) {
                if (rawPassword == null || encodedPassword == null || encodedPassword.isBlank()) {
                    return false;
                }
                if (encodedPassword.startsWith(SHA256_BCRYPT_PREFIX)) {
                    return bcrypt.matches(sha256Base64(rawPassword), encodedPassword.substring(SHA256_BCRYPT_PREFIX.length()));
                }
                String legacy = encodedPassword.startsWith("{bcrypt}")
                        ? encodedPassword.substring("{bcrypt}".length())
                        : encodedPassword;
                return bcrypt.matches(rawPassword, legacy);
            }

            @Override
            public boolean upgradeEncoding(String encodedPassword) {
                return encodedPassword != null && !encodedPassword.startsWith(SHA256_BCRYPT_PREFIX);
            }
        };
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration authConfig) throws Exception {
        return authConfig.getAuthenticationManager();
    }

    @Bean
    public org.springframework.boot.web.servlet.FilterRegistrationBean<JwtAuthenticationFilter> jwtServletRegistration() {
        var registration = new org.springframework.boot.web.servlet.FilterRegistrationBean<>(jwtAuthenticationFilter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ASYNC).permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/billing/momo/ipn").permitAll()
                        // Container readiness/liveness only; the reverse proxy does not expose Actuator.
                        .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                        .requestMatchers("/api/v1/auth/sessions", "/api/v1/auth/sessions/**", "/api/v1/auth/logout").authenticated()
                        .requestMatchers("/api/v1/auth/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/jobs", "/api/v1/jobs/*").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/taxonomy/skills/search", "/api/v1/taxonomy/industries", "/api/v1/taxonomy/categories").permitAll()
                        // OpenAPI / Swagger UI
                        .requestMatchers(
                                "/v3/api-docs",
                                "/v3/api-docs/**",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/swagger-ui/index.html"
                        ).permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/candidate/cvs/*/attachments/*")
                            .hasAnyRole("CANDIDATE", "HR", "ADMIN")
                        // Candidate-only endpoints
                        .requestMatchers("/api/v1/candidate/**").hasRole("CANDIDATE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/processing/candidate/**").hasRole("CANDIDATE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/processing/cvs/**").hasRole("CANDIDATE")
                        // HR-only & HR/Admin endpoints
                        .requestMatchers("/api/v1/recruiter/**").hasRole("HR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/jobs/draft").hasRole("HR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/jobs/*/publish").hasRole("HR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/jobs/*/close").hasRole("HR")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/jobs/*").hasRole("HR")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/jobs/*").hasRole("HR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/processing/jobs/**").hasAnyRole("HR", "ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/v1/matching/jobs/*/candidates/*").hasAnyRole("HR", "ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/matching/jobs/*/rankings").hasAnyRole("HR", "ADMIN")
                        .requestMatchers("/api/v1/hr/**").hasAnyRole("HR", "ADMIN")
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .anyRequest().authenticated()
                )
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(authenticationEntryPoint())
                        .accessDeniedHandler(accessDeniedHandler())
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> origins = Arrays.stream(corsAllowedOrigins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isBlank())
                .distinct()
                .toList();
        if (origins.isEmpty() || origins.stream().anyMatch("*"::equals)) {
            throw new IllegalStateException(
                    "app.security.cors.allowed-origins must contain exact origins; wildcard is forbidden when credentials are enabled");
        }
        configuration.setAllowedOrigins(origins);
        configuration.setAllowedMethods(Arrays.asList("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(Arrays.asList(
                "Authorization",
                "Content-Type",
                "Accept",
                "Origin",
                "X-Requested-With",
                "Access-Control-Request-Method",
                "Access-Control-Request-Headers", "Last-Event-ID", "X-Request-ID",
                "If-Match", "If-None-Match", "X-MidCV-Session"
        ));
        configuration.setExposedHeaders(List.of(
                "Authorization", "X-Request-ID", "Content-Disposition", "ETag"
        ));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public AuthenticationEntryPoint authenticationEntryPoint() {
        return (request, response, authException) -> {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            ApiResponse<Void> errorResponse = ApiResponse.error(
                    ErrorCode.ACCESS_DENIED,
                    "Yêu cầu xác thực tài khoản hoặc phiên làm việc đã hết hạn.",
                    null
            );
            objectMapper.writeValue(response.getWriter(), errorResponse);
        };
    }

    @Bean
    public AccessDeniedHandler accessDeniedHandler() {
        return (request, response, accessDeniedException) -> {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            ApiResponse<Void> errorResponse = ApiResponse.error(
                    ErrorCode.ACCESS_DENIED,
                    "Bạn không có quyền truy cập tài nguyên này.",
                    null
            );
            objectMapper.writeValue(response.getWriter(), errorResponse);
        };
    }
}
