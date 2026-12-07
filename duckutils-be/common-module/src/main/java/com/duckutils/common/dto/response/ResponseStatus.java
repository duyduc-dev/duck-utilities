package com.duckutils.common.dto.response;

import org.springframework.http.HttpStatus;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum ResponseStatus {
    OK("200000", "Success", HttpStatus.OK),

    BAD_REQUEST("400000", "Bad Request", HttpStatus.BAD_REQUEST),
    VALIDATE_FAILED("400001", "Validate failed", HttpStatus.BAD_REQUEST),

    CONFLICT("409000", "Conflict", HttpStatus.CONFLICT),
    EMAIL_ALREADY_EXISTS("409001", "Email already exists", HttpStatus.CONFLICT),
    USERNAME_EXISTS("409002", "Username already exists", HttpStatus.CONFLICT),

    NOT_FOUND("404000", "Resource Not Found", HttpStatus.NOT_FOUND),
    USER_NOT_FOUND("404001", "User not found", HttpStatus.NOT_FOUND),
    ROLE_NOT_FOUND("404002", "Role not found", HttpStatus.NOT_FOUND),

    UNAUTHORIZED("401000", "Unauthorized or Access Token is expired.", HttpStatus.UNAUTHORIZED),
    USERNAME_PASSWORD_INVALID("401001", "The email or password you entered is invalid.", HttpStatus.UNAUTHORIZED),
    INVALID_REFRESH_TOKEN("401002", "Invalid or expired refresh token", HttpStatus.UNAUTHORIZED),
    TOKEN_EXPIRED("401003", "Access token has expired", HttpStatus.UNAUTHORIZED),

    FORBIDDEN("403000", "Access denied.", HttpStatus.FORBIDDEN),
    ACCOUNT_DISABLED("403001", "Account is disabled", HttpStatus.FORBIDDEN),

    INTERNAL_SERVER_ERROR("500000", "Internal Server Error", HttpStatus.INTERNAL_SERVER_ERROR);

    private final String code;
    private final String message;
    private final HttpStatus httpStatus;
}