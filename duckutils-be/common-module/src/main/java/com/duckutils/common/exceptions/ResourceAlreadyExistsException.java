package com.duckutils.common.exceptions;

import com.duckutils.common.dto.response.ResponseStatus;

import lombok.Getter;

@Getter
public class ResourceAlreadyExistsException extends ApiException {

    public ResourceAlreadyExistsException() {
        super(ResponseStatus.CONFLICT);
    }

    public ResourceAlreadyExistsException(String message) {
        super(ResponseStatus.CONFLICT, message);
    }

    public ResourceAlreadyExistsException(ResponseStatus responseStatus) {
        super(responseStatus);
    }

    public ResourceAlreadyExistsException(ResponseStatus responseStatus, String message) {
        super(responseStatus, message);
    }
}