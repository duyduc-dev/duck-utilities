package com.duckutils.agent.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;

/**
 * The page a document is shown and exported on: {@code fontSize} in points, margins in millimetres. The font
 * {@code app} is the web app's own, what a document without settings uses. All are required. {@code fontSize} is a whole number (a decimal type, so that 10.5 is refused rather than cut to 10).
 */
public record PageSettings(
        @NotNull @Pattern(regexp = "app|times|arial|courier") String fontFamily,
        @NotNull @DecimalMin("8") @DecimalMax("32") @Digits(integer = 2, fraction = 0) BigDecimal fontSize,
        @NotNull @DecimalMin("0") @DecimalMax("60") BigDecimal marginTop,
        @NotNull @DecimalMin("0") @DecimalMax("60") BigDecimal marginBottom,
        @NotNull @DecimalMin("0") @DecimalMax("60") BigDecimal marginLeft,
        @NotNull @DecimalMin("0") @DecimalMax("60") BigDecimal marginRight,
        @NotNull @Pattern(regexp = "a4|auto") String pageWidth,
        @NotNull Boolean justify,
        @NotNull Boolean indent
) {
}
