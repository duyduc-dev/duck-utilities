package com.duckutils.common.exceptions;

import com.duckutils.common.dto.response.ResponseStatus;
import lombok.Getter;

import java.time.Instant;

/** A new model run is refused: the window {@code scope} is used up until {@code resetsAt}. */
@Getter
public class UsageLimitReachedException extends ApiException {

    /** The {@code data} of the answer. {@code resetsAt} is null when waiting does not help (a limit of 0). */
    public record Details(String scope, Instant resetsAt) {
    }

    private final Details details;

    public UsageLimitReachedException(String scope, Instant resetsAt) {
        super(ResponseStatus.USAGE_LIMIT_REACHED);
        this.details = new Details(scope, resetsAt);
    }
}
