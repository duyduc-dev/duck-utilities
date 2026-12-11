package com.duckutils.agent.enums;

/** How an artifact came into a conversation, and so into the list of artifacts its replies may use. */
public enum ArtifactLinkSource {
    /** The conversation made it. */
    CREATED,
    /** The user pasted its link in a message. */
    LINK,
    /** The user chose it in the right panel. */
    PICKER,
    /** The user mentioned it with @. */
    MENTION
}
