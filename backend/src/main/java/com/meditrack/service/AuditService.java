package com.meditrack.service;

import com.meditrack.model.AuditLog;
import com.meditrack.repository.AuditLogRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Writes immutable audit entries for sensitive record access and changes. */
@Service
public class AuditService {
    private final AuditLogRepository auditLogs;

    public AuditService(AuditLogRepository auditLogs) { this.auditLogs = auditLogs; }

    @Transactional
    public void log(String actorEmail, String actorRole, String action, String resource, String details) {
        auditLogs.save(new AuditLog(actorEmail, actorRole, action, resource, details));
    }
}
