-- A reset of scope ALL clears both windows at once. The windows themselves stay SESSION and WEEK.
ALTER TABLE usage_resets
    DROP CONSTRAINT usage_resets_scope_check,
    ADD CONSTRAINT usage_resets_scope_check CHECK (scope IN ('SESSION', 'WEEK', 'ALL'));
