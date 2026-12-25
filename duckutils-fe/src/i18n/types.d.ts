import common from "../../public/locales/vi/common.json";
import errors from "../../public/locales/vi/errors.json";
import auth from "../../public/locales/vi/auth.json";
import nav from "../../public/locales/vi/nav.json";
import chat from "../../public/locales/vi/chat.json";
import dashboard from "../../public/locales/vi/dashboard.json";
import jobs from "../../public/locales/vi/jobs.json";
import artifacts from "../../public/locales/vi/artifacts.json";
import editor from "../../public/locales/vi/editor.json";
import admin from "../../public/locales/vi/admin.json";
import settings from "../../public/locales/vi/settings.json";
import privacy from "../../public/locales/vi/privacy.json";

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
