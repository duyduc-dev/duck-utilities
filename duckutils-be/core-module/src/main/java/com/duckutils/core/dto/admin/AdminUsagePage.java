package com.duckutils.core.dto.admin;

import java.util.List;

public record AdminUsagePage(List<AdminUsageUser> items, long total) {
}
