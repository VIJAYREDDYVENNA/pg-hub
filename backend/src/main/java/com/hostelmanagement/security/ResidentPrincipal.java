package com.hostelmanagement.security;

/**
 * Authenticated resident of the resident portal, resolved from a JWT on every request.
 *
 * <p>This is deliberately <strong>not</strong> an {@link AuthUser} and not related to it by type.
 * {@code CurrentUser.getOrNull()} tests {@code instanceof AuthUser}, so every staff service — including
 * {@code HostelAccessService}, the isolation chokepoint — throws 401 rather than acting on a resident that
 * reached it by mistake. That fail-closed behaviour is the main reason residents are not rows in {@code users}.
 *
 * <p>{@code hostelId} and {@code admissionId} are resolved per request rather than pinned into the token,
 * because a resident can be transferred between hostels during the life of an access token.
 *
 * @param readOnly true once the resident has checked out: they keep their invoices, receipts and history
 *                 for the owner's grace period, but can no longer change anything.
 */
public record ResidentPrincipal(Long residentId, Long ownerId, Long hostelId, Long admissionId,
                                String fullName, String mobile, boolean readOnly) {

    public boolean hasActiveStay() {
        return admissionId != null;
    }
}
