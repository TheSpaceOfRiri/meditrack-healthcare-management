package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.CommonDtos.NotificationDto;
import com.meditrack.model.User;
import com.meditrack.repository.NotificationRepository;
import com.meditrack.repository.UserRepository;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/notifications")
@SecurityRequirement(name = "bearerAuth")
public class NotificationController {
    private final NotificationRepository notifications;
    private final UserRepository users;

    public NotificationController(NotificationRepository notifications, UserRepository users) {
        this.notifications = notifications; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<NotificationDto>>> list(@AuthenticationPrincipal UserDetails principal) {
        User user = current(principal);
        var list = notifications.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(n -> new NotificationDto(n.getId(), n.getTitle(), n.getMessage(), n.getType(),
                        n.isRead(), n.getCreatedAt().toString())).toList();
        return ResponseEntity.ok(ApiResponse.ok(list));
    }

    @PatchMapping("/{id}/read")
    @Transactional
    public ResponseEntity<ApiResponse<String>> markRead(@AuthenticationPrincipal UserDetails principal,
                                                        @PathVariable Long id) {
        User user = current(principal);
        var n = notifications.findById(id).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Notification not found."));
        if (!n.getUser().getId().equals(user.getId())) {
            throw new com.meditrack.exception.ForbiddenException("You can only manage your own notifications.");
        }
        n.setRead(true);
        notifications.save(n);
        return ResponseEntity.ok(ApiResponse.ok("Notification marked as read.", null));
    }

    @PatchMapping("/read-all")
    @Transactional
    public ResponseEntity<ApiResponse<String>> markAllRead(@AuthenticationPrincipal UserDetails principal) {
        User user = current(principal);
        notifications.findByUserIdOrderByCreatedAtDesc(user.getId()).forEach(n -> n.setRead(true));
        return ResponseEntity.ok(ApiResponse.ok("All notifications marked as read.", null));
    }
}
