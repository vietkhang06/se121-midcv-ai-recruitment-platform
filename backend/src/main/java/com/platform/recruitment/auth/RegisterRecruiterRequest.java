package com.platform.recruitment.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class RegisterRecruiterRequest {

    @NotBlank(message = "Email is required")
    @Email(message = "Invalid email format")
    @Size(max = 255, message = "Email must not exceed 255 characters")
    private String email;

    @NotBlank(message = "Password is required")
    @Size(min = 15, max = 512, message = "Password must be between 15 and 256 Unicode characters long")
    private String password;

    @NotBlank(message = "Full name is required")
    @Size(min = 2, max = 100, message = "Full name must be between 2 and 100 characters")
    private String fullName;

    @NotBlank(message = "Company name is required")
    private String companyName;

    private String companyTaxCode;

    @Size(max = 50)
    private String phone;

    @Size(max = 500)
    private String companyAddress;

    private String companyWebsite;

    private String companyIndustry;
}
