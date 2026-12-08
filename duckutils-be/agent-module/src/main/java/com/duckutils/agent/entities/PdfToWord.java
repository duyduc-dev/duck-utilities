package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/** A conversion of a PDF into a Word file. */
@Entity
@Table(name = "pdf_to_word_conversions")
@Getter
@Setter
public class PdfToWord extends AgentTask {

    /** Pages that had to be read with OCR. */
    @Column(name = "scanned_pages")
    private Integer scannedPages;
}
