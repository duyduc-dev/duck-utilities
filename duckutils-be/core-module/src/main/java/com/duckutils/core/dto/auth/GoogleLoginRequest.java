package com.duckutils.core.dto.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GoogleLoginRequest {

    /** The ID token (a JWT) that Google Identity Services gave the browser. */
    @ToString.Exclude
    @NotBlank
    @Size(max = 8192)
    private String credential;
}
