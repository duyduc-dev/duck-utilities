package com.duckutils.agent.dto;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SendMessageRequestTest {

    final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void aModelIdWithASlashIsAccepted() {
        assertThat(validator.validate(new SendMessageRequest("hi", "claude/claude-opus"))).isEmpty();
        assertThat(validator.validate(new SendMessageRequest("hi", "claude/claude-sonnet"))).isEmpty();
        assertThat(validator.validate(new SendMessageRequest("hi", "claude/claude-haiku"))).isEmpty();
    }
}
