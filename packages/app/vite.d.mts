import type { AliasOptions, PluginOption } from "vite";

/** The plugins that build the DuckAI app. */
export function appPlugins(): PluginOption[];

/** The `@` alias of the app's source. */
export function appAlias(): AliasOptions;
