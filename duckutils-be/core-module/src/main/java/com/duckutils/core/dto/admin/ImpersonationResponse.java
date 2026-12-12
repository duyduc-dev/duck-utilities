package com.duckutils.core.dto.admin;

import lombok.ToString;

/** A short access token of the user the admin signs in as. There is no refresh token. */
public record ImpersonationResponse(@ToString.Exclude String accessToken, long expiresIn, AdminUserResponse user) {
}
