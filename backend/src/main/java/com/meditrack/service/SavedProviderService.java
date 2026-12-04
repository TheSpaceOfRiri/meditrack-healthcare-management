package com.meditrack.service;

import com.meditrack.dto.SavedProviderDtos.*;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.Patient;
import com.meditrack.model.SavedProvider;
import com.meditrack.model.User;
import com.meditrack.repository.SavedProviderRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** A signed-in patient's saved hospitals/doctors (toggle semantics). */
@Service
public class SavedProviderService {
    private final SavedProviderRepository saved;
    private final AuthorizationService authorization;

    public SavedProviderService(SavedProviderRepository saved, AuthorizationService authorization) {
        this.saved = saved; this.authorization = authorization;
    }

    public List<SavedProviderDto> list(User user) {
        Patient patient = authorization.requirePatient(user);
        return saved.findByPatientId(patient.getId()).stream()
                .map(SavedProviderService::toDto).toList();
    }

    @Transactional
    public ToggleSavedResponse toggle(User user, ToggleSavedRequest req) {
        Patient patient = authorization.requirePatient(user);
        var existing = saved.findByPatientIdAndTargetTypeAndTargetId(
                patient.getId(), req.targetType(), req.targetId());
        if (existing.isPresent()) {
            saved.delete(existing.get());
            return new ToggleSavedResponse(false, null);
        }
        SavedProvider sp = new SavedProvider();
        sp.setPatient(patient);
        sp.setTargetType(req.targetType());
        sp.setTargetId(req.targetId());
        return new ToggleSavedResponse(true, toDto(saved.save(sp)));
    }

    @Transactional
    public void remove(User user, Long id) {
        Patient patient = authorization.requirePatient(user);
        SavedProvider sp = saved.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Saved provider not found."));
        if (!sp.getPatient().getId().equals(patient.getId())) {
            throw new ForbiddenException("You can only remove your own saved providers.");
        }
        saved.delete(sp);
    }

    private static SavedProviderDto toDto(SavedProvider sp) {
        return new SavedProviderDto(sp.getId(), sp.getTargetType().name(), sp.getTargetId(), sp.getCreatedAt());
    }
}
