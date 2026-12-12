package com.duckutils.agent.dto;

/** How much a user has used the app, for the admin page. */
public record UserActivityResponse(long conversations, long pdfTranslations, long pdfToWordJobs) {
}
