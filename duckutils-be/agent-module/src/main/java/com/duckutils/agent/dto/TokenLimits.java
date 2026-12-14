package com.duckutils.agent.dto;

import jakarta.validation.constraints.PositiveOrZero;

/** The limits of the two windows in tokens; null is unlimited. */
public record TokenLimits(
        @PositiveOrZero Long sessionTokenLimit,
        @PositiveOrZero Long weeklyTokenLimit
) {
}
