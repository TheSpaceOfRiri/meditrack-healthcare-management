package com.meditrack.service;

import com.meditrack.model.Notification;
import com.meditrack.model.User;
import com.meditrack.repository.NotificationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
    private final NotificationRepository notifications;

    public NotificationService(NotificationRepository notifications) { this.notifications = notifications; }

    @Transactional
    public void notify(User user, String title, String message, String type) {
        Notification n = new Notification();
        n.setUser(user); n.setTitle(title); n.setMessage(message); n.setType(type);
        notifications.save(n);
    }
}
