package com.duckutils.agent.services.impl;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Finds text that looks like a password, key, token or card number, which is never remembered. */
final class SecretDetector {

    private static final Pattern[] PATTERNS = {
            Pattern.compile("-----BEGIN [A-Z ]*PRIVATE KEY"),
            // keys and tokens of common services
            Pattern.compile("\\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}"
                    + "|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,})"),
            Pattern.compile("\\beyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}"),
            // "password is ...", "api key: ..."
            Pattern.compile("(password|passwd|passcode|pwd|secret|api[ _-]?key|access[ _-]?key|token|mật khẩu)"
                    + "\\s*(:|=|\\bis\\b|\\blà\\b)\\s*\\S{4,}",
                    Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE),
            // a long random string: small letters, capitals and digits together
            Pattern.compile("(?<![A-Za-z0-9+_-])(?=[A-Za-z0-9+_-]*[a-z])(?=[A-Za-z0-9+_-]*[A-Z])"
                    + "(?=[A-Za-z0-9+_-]*[0-9])[A-Za-z0-9+_-]{32,}"),
    };

    /** 13 to 19 digits, maybe grouped by spaces or dashes. */
    private static final Pattern CARD = Pattern.compile("(?<![0-9])[0-9](?:[ -]?[0-9]){12,18}(?![0-9])");

    private SecretDetector() {
    }

    static boolean looksSecret(String text) {
        for (Pattern pattern : PATTERNS) {
            if (pattern.matcher(text).find()) {
                return true;
            }
        }
        Matcher card = CARD.matcher(text);
        while (card.find()) {
            if (passesLuhn(card.group().replaceAll("[ -]", ""))) {
                return true;
            }
        }
        return false;
    }

    private static boolean passesLuhn(String digits) {
        int sum = 0;
        for (int i = 0; i < digits.length(); i++) {
            int digit = digits.charAt(digits.length() - 1 - i) - '0';
            if (i % 2 == 1) {
                digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
            }
            sum += digit;
        }
        return sum % 10 == 0;
    }
}
