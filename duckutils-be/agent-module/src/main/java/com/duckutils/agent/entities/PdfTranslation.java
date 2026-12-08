package com.duckutils.agent.entities;

import com.duckutils.common.entities.BaseEntity;
import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Entity
@Table(name = "pdf_translations")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PdfTranslation extends BaseEntity {

    /** Also the thread id of the run on the agent service. */
    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "file_name", nullable = false)
    private String fileName;

    @Column(name = "source_language", nullable = false, length = 10)
    private String sourceLanguage;

    @Column(name = "target_language", nullable = false, length = 10)
    private String targetLanguage;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private PdfTranslationStatus status;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "steps", nullable = false)
    private List<Step> steps;

    @Column(name = "progress_total")
    private Integer progressTotal;

    @Column(name = "progress_completed")
    private Integer progressCompleted;

    @Column(name = "progress_failed")
    private Integer progressFailed;

    @Column(name = "page_count")
    private Integer pageCount;

    @Column(name = "error", columnDefinition = "text")
    private String error;

    @Column(name = "retry_of")
    private UUID retryOf;

    /** Path in the source bucket; a retry reuses it. */
    @Column(name = "source_path", nullable = false)
    private String sourcePath;

    /** Path in the result bucket, once completed. */
    @Column(name = "result_path")
    private String resultPath;

    /** Last time the agent service answered about this run. */
    @Column(name = "last_contact_at", nullable = false)
    private Instant lastContactAt;

    /** One step of a translation. */
    public record Step(String id, String label, Status status) {

        /** The step statuses the agent reports. */
        public enum Status {
            WAITING, RUNNING, COMPLETED, FAILED;

            /** A value this backend does not know counts as waiting. */
            public static Status from(String value) {
                return Arrays.stream(values())
                        .filter(status -> status.value().equals(value))
                        .findFirst()
                        .orElse(WAITING);
            }

            @JsonValue
            public String value() {
                return name().toLowerCase(Locale.ROOT);
            }
        }

        /** Shown until the agent reports its steps; same ids and labels as it uses. */
        public static List<Step> initial() {
            return List.of(
                    new Step("pdf_translation.download_pdf", "Download PDF", Status.WAITING),
                    new Step("pdf_translation.extract_pdf_content", "Extract Content", Status.WAITING),
                    new Step("pdf_translation.translate_content", "Translate Content", Status.WAITING),
                    new Step("pdf_translation.rebuild_pdf", "Rebuild PDF", Status.WAITING),
                    new Step("pdf_translation.upload_pdf", "Upload PDF", Status.WAITING));
        }

        public Step withStatus(Status newStatus) {
            return new Step(id, label, newStatus);
        }
    }
}
