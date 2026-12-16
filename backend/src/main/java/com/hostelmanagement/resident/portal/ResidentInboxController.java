package com.hostelmanagement.resident.portal;

import com.hostelmanagement.common.PageResponse;
import com.hostelmanagement.notification.push.ResidentNotificationService;
import com.hostelmanagement.notification.push.ResidentNotificationService.ResidentNotificationDto;
import com.hostelmanagement.security.CurrentResident;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** The signed-in resident's notifications and phones. No resident id is ever taken from the caller. */
@Tag(name = "Resident notifications")
@RestController
@RequestMapping("/api/resident")
@RequiredArgsConstructor
public class ResidentInboxController {

    private final ResidentNotificationService notifications;

    public record DeviceRequest(@NotBlank @Size(max = 255)
                                @Pattern(regexp = "Expo(nent)?PushToken\\[.+]", message = "Not a push token") String token,
                                @NotBlank @Pattern(regexp = "ANDROID|IOS") String platform) {
    }

    public record RemoveDeviceRequest(@NotBlank @Size(max = 255) String token) {
    }

    @PostMapping("/devices")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void register(@Valid @RequestBody DeviceRequest req) {
        notifications.registerDevice(me(), req.token(), req.platform());
    }

    @DeleteMapping("/devices")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@Valid @RequestBody RemoveDeviceRequest req) {
        notifications.removeDevice(me(), req.token());
    }

    @GetMapping("/notifications")
    public PageResponse<ResidentNotificationDto> list(@RequestParam(defaultValue = "0") int page,
                                                      @RequestParam(defaultValue = "20") int size) {
        return notifications.list(me(), page, size);
    }

    @GetMapping("/notifications/unread-count")
    public Map<String, Long> unread() {
        return Map.of("count", notifications.unreadCount(me()));
    }

    @PostMapping("/notifications/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void read(@PathVariable Long id) {
        notifications.markRead(me(), id);
    }

    @PostMapping("/notifications/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void readAll() {
        notifications.markAllRead(me());
    }

    private Long me() {
        return CurrentResident.get().residentId();
    }
}
