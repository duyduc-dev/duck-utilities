package com.duckutils.common.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.Data;

@Data
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ResponseDto<T extends Object> {
    private String status;
    private String message;
    private T data;

    public ResponseDto(ResponseStatus status, T data, String message) {
        this.status = status.getCode();
        this.data = data;
        this.message = message;
    }

    public ResponseDto(ResponseStatus status, String message) {
        this.status = status.getCode();
        this.data = null;
        this.message = message;
    }

    public ResponseDto(ResponseStatus status) {
        this.status = status.getCode();
        this.data = null;
        this.message = status.getMessage();
    }

    public ResponseDto(T data) {
        this.status = ResponseStatus.OK.getCode();
        this.data = data;
        this.message = ResponseStatus.OK.getMessage();
    }

    public static <T> ResponseDto<T> success(T data) {
        return new ResponseDto<>(data);
    }
}