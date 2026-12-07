package com.duckutils.common.exceptions;

import com.duckutils.common.dto.response.ResponseStatus;

import lombok.Getter;

@Getter
public class ForbiddenException extends ApiException {

    public ForbiddenException() {
        super(ResponseStatus.FORBIDDEN);
    }

    public ForbiddenException(String message) {
        super(ResponseStatus.FORBIDDEN, message);
    }

    public ForbiddenException(ResponseStatus responseStatus) {
        super(responseStatus);
    }

    public ForbiddenException(ResponseStatus responseStatus, String message) {
        super(responseStatus, message);
    }
}