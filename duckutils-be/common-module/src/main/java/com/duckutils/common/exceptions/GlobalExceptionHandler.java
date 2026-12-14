package com.duckutils.common.exceptions;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ResponseDto<?>> handleValidationExceptions(MethodArgumentNotValidException ex) {
        StringBuilder sb = new StringBuilder();
        ex
                .getBindingResult()
                .getFieldErrors()
                .forEach(error -> sb.append(error.getField()).append(": ").append(error.getDefaultMessage())
                        .append("; "));
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.BAD_REQUEST, sb.toString().trim());
        return json(response, ResponseStatus.BAD_REQUEST.getHttpStatus());
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ResponseDto<?>> handleConstraintViolation(
            ConstraintViolationException ex) {

        String message = ex.getConstraintViolations()
                .iterator()
                .next()
                .getMessage();

        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.VALIDATE_FAILED, message);
        return json(response, ResponseStatus.VALIDATE_FAILED.getHttpStatus());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ResponseDto<?>> handleUnreadableBody(HttpMessageNotReadableException ex) {
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.BAD_REQUEST, "Malformed or invalid request body");
        return json(response, ResponseStatus.BAD_REQUEST.getHttpStatus());
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ResponseDto<?>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.BAD_REQUEST,
                "Invalid value for parameter '" + ex.getName() + "'");
        return json(response, ResponseStatus.BAD_REQUEST.getHttpStatus());
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ResponseDto<?>> handleMissingParameter(MissingServletRequestParameterException ex) {
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.BAD_REQUEST,
                "Missing required parameter '" + ex.getParameterName() + "'");
        return json(response, ResponseStatus.BAD_REQUEST.getHttpStatus());
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ResponseDto<?>> handleUploadTooLarge(MaxUploadSizeExceededException ex) {
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.BAD_REQUEST, "The file is larger than 50 MB");
        return json(response, ResponseStatus.BAD_REQUEST.getHttpStatus());
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ResponseDto<?>> handleMissingPart(MissingServletRequestPartException ex) {
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.BAD_REQUEST,
                "Missing required part '" + ex.getRequestPartName() + "'");
        return json(response, ResponseStatus.BAD_REQUEST.getHttpStatus());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ResponseDto<?>> handleNoResource(NoResourceFoundException ex) {
        return json(new ResponseDto<>(ResponseStatus.NOT_FOUND), ResponseStatus.NOT_FOUND.getHttpStatus());
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ResponseDto<?>> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        return json(new ResponseDto<>(ResponseStatus.METHOD_NOT_ALLOWED), ResponseStatus.METHOD_NOT_ALLOWED.getHttpStatus());
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ResponseDto<?>> handleMediaTypeNotSupported(HttpMediaTypeNotSupportedException ex) {
        return json(new ResponseDto<>(ResponseStatus.UNSUPPORTED_MEDIA_TYPE), ResponseStatus.UNSUPPORTED_MEDIA_TYPE.getHttpStatus());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ResponseDto<?>> handleGeneric(Exception ex, HttpServletResponse servletResponse) {
        if (servletResponse.isCommitted()) {
            // a stream that already started: nothing more can be said, least of all in the middle of it
            log.warn("A response ended early: {}", ex.toString());
            return null;
        }
        log.error(ex.getMessage(), ex);
        ResponseDto<?> response = new ResponseDto<>(ResponseStatus.INTERNAL_SERVER_ERROR, ex.getMessage());
        return json(response, ResponseStatus.INTERNAL_SERVER_ERROR.getHttpStatus());
    }

    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<ResponseDto<?>> handleUnauthorizedException(UnauthorizedException ex) {
        ResponseDto<?> response = new ResponseDto<>(ex.getResponseStatus(), ex.getMessage());
        return json(response, ex.getResponseStatus().getHttpStatus());
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ResponseDto<?>> handleForbiddenException(ForbiddenException ex) {
        ResponseDto<?> response = new ResponseDto<>(ex.getResponseStatus(), ex.getMessage());
        return json(response, ex.getResponseStatus().getHttpStatus());
    }

    @ExceptionHandler(ResourceAlreadyExistsException.class)
    public ResponseEntity<ResponseDto<?>> handleResourceAlreadyExistsException(ResourceAlreadyExistsException ex) {
        ResponseDto<?> response = new ResponseDto<>(ex.getResponseStatus(), ex.getMessage());
        return json(response, ex.getResponseStatus().getHttpStatus());
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ResponseDto<?>> handleResourceNotFoundException(ResourceNotFoundException ex) {
        ResponseDto<?> response = new ResponseDto<>(ex.getResponseStatus(), ex.getMessage());
        return json(response, ex.getResponseStatus().getHttpStatus());
    }

    @ExceptionHandler(UsageLimitReachedException.class)
    public ResponseEntity<ResponseDto<?>> handleUsageLimit(UsageLimitReachedException ex) {
        ResponseDto<?> response = new ResponseDto<>(ex.getResponseStatus(), ex.getDetails(), ex.getMessage());
        return json(response, ex.getResponseStatus().getHttpStatus());
    }

    // Fallback for ApiException thrown directly (not one of the subclasses above),
    // so its ResponseStatus code/HTTP status is honored instead of falling through
    // to the generic 500 handler.
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ResponseDto<?>> handleApiException(ApiException ex) {
        ResponseDto<?> response = new ResponseDto<>(ex.getResponseStatus(), ex.getMessage());
        return json(response, ex.getResponseStatus().getHttpStatus());
    }

    /**
     * JSON whatever the request accepts: a request for an event stream that fails before the stream starts must
     * still get its status and message.
     */
    private static ResponseEntity<ResponseDto<?>> json(ResponseDto<?> body, HttpStatus status) {
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(body);
    }
}
