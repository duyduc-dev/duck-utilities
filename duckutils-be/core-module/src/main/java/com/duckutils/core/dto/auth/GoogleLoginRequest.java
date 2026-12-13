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

    /** The OAuth access token that Google's sign-in popup gave the browser. */
    @ToString.Exclude
    @NotBlank
    @Size(max = 8192)
    private String accessToken;
}
