package com.duckutils.core.service;

import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.usermanagement.entities.AuditLog;
import com.duckutils.usermanagement.repositories.AuditLogRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.UUID;

/** Writes the audit log. It joins the caller's transaction, so an action and its record stand or fall together. */
@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditLogRepository auditLogs;
    private final UserRepository users;
    private final ObjectMapper json;

    @Transactional
    public void record(
            AdminActor actor,
            String action,
            String entityType,
            UUID entityId,
            Object oldValues,
            Object newValues
    ) {
        AuditLog entry = AuditLog.builder()
                .user(users.getReferenceById(actor.id()))
                .action(action)
                .entityType(entityType)
                .entityId(entityId)
                .oldValues(toJson(oldValues))
                .newValues(toJson(newValues))
                .ipAddress(toAddress(actor.ipAddress()))
                .userAgent(actor.userAgent())
                .build();
        auditLogs.save(entry);
    }

    private String toJson(Object values) {
        if (values == null) {
            return null;
        }
        try {
            return json.writeValueAsString(values);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("The audit values cannot be written", e);
        }
    }

    /** Only an address as written (never a host name, which would be looked up). */
    private static InetAddress toAddress(String text) {
        if (text == null || !text.matches("[0-9a-fA-F:.]+")) {
            return null;
        }
        try {
            return InetAddress.getByName(text);
        } catch (UnknownHostException e) {
            return null;
        }
    }
}
