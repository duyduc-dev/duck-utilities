import common from "../../locales/vi/common.json";
import errors from "../../locales/vi/errors.json";
import auth from "../../locales/vi/auth.json";
import nav from "../../locales/vi/nav.json";
import chat from "../../locales/vi/chat.json";
import dashboard from "../../locales/vi/dashboard.json";
import jobs from "../../locales/vi/jobs.json";
import artifacts from "../../locales/vi/artifacts.json";
import editor from "../../locales/vi/editor.json";
import admin from "../../locales/vi/admin.json";
import settings from "../../locales/vi/settings.json";
import privacy from "../../locales/vi/privacy.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof common;
      errors: typeof errors;
      auth: typeof auth;
      nav: typeof nav;
      chat: typeof chat;
      dashboard: typeof dashboard;
      jobs: typeof jobs;
      artifacts: typeof artifacts;
      editor: typeof editor;
      admin: typeof admin;
      settings: typeof settings;
      privacy: typeof privacy;
    };
  }
}
