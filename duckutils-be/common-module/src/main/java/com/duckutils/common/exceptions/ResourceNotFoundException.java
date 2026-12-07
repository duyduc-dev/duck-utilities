package com.duckutils.common.exceptions;

import com.duckutils.common.dto.response.ResponseStatus;

import lombok.Getter;

@Getter
public class ResourceNotFoundException extends ApiException {

    public ResourceNotFoundException() {
        super(ResponseStatus.NOT_FOUND);
    }

    public ResourceNotFoundException(String message) {
        super(ResponseStatus.NOT_FOUND, message);
    }

    public ResourceNotFoundException(ResponseStatus responseStatus) {
        super(responseStatus);
    }

    public ResourceNotFoundException(ResponseStatus responseStatus, String message) {
        super(responseStatus, message);
    }
}