package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "pdf_translations")
@Getter
@Setter
public class PdfTranslation extends AgentTask {

    @Column(name = "target_language", nullable = false, length = 10)
    private String targetLanguage;

    @Column(name = "progress_total")
    private Integer progressTotal;

    @Column(name = "progress_completed")
    private Integer progressCompleted;

    @Column(name = "progress_failed")
    private Integer progressFailed;
}
