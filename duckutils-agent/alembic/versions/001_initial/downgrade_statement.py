"""SQL that reverts 001_initial."""

DROP_PDF_TRANSLATION_PAGES = """
DROP TABLE pdf_translation_pages;
"""

DROP_PDF_TRANSLATIONS = """
DROP TABLE pdf_translations;
"""

DROP_JOBS = """
DROP TABLE jobs;
DROP TYPE job_status;
DROP TYPE job_source;
"""

DROP_AGENT_USERS = """
DROP TABLE agent_users;
"""

DOWNGRADE_STATEMENTS = [
    DROP_PDF_TRANSLATION_PAGES,
    DROP_PDF_TRANSLATIONS,
    DROP_JOBS,
    DROP_AGENT_USERS,
]
