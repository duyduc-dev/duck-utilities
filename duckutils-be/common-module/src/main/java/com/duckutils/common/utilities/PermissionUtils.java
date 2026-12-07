package com.duckutils.common.utilities;

import java.util.Set;

public class PermissionUtils {

    public static boolean hasPermission(Set<String> userPermissions, String requiredPermission) {
        if (userPermissions == null || userPermissions.isEmpty()) {
            return false;
        }
        return userPermissions.contains(requiredPermission) || userPermissions.contains("*");
    }

    public static boolean hasAnyPermission(Set<String> userPermissions, Set<String> requiredPermissions) {
        if (userPermissions == null || userPermissions.isEmpty() || requiredPermissions == null || requiredPermissions.isEmpty()) {
            return false;
        }
        return userPermissions.stream().anyMatch(p -> requiredPermissions.contains(p) || "*".equals(p));
    }

    public static boolean hasAllPermissions(Set<String> userPermissions, Set<String> requiredPermissions) {
        if (userPermissions == null || userPermissions.isEmpty() || requiredPermissions == null || requiredPermissions.isEmpty()) {
            return false;
        }
        return requiredPermissions.stream().allMatch(p -> userPermissions.contains(p) || "*".equals(p));
    }

    public static boolean isAdmin(Set<String> userRoles) {
        return userRoles != null && userRoles.contains("ROLE_ADMIN");
    }
}