import { getFeatureFlags } from "@/api/featureFlags";
import { FeatureFlagKey } from "@/api/featureFlags/models";
import { createFeatureFlagClient } from "./client";

/*
 * The flags are fetched the first time one is asked for, and kept until the page is reloaded.
 */
const client = createFeatureFlagClient(getFeatureFlags);

/** Whether the chat is answered by an agent through Herdr (the flag `herdr_chat`). */
export const isHerdrToolEnabled = () => client.isEnabled(FeatureFlagKey.HerdrChat);
