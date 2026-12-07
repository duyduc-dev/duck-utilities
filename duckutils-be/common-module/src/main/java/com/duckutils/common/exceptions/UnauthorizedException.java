package com.duckutils.common.exceptions;

import com.duckutils.common.dto.response.ResponseStatus;

import lombok.Getter;

@Getter
public class UnauthorizedException extends ApiException {

    public UnauthorizedException() {
        super(ResponseStatus.UNAUTHORIZED);
    }

    public UnauthorizedException(String message) {
        super(ResponseStatus.UNAUTHORIZED, message);
    }

    public UnauthorizedException(ResponseStatus responseStatus) {
        super(responseStatus);
    }

    public UnauthorizedException(ResponseStatus responseStatus, String message) {
        super(responseStatus, message);
    }
}