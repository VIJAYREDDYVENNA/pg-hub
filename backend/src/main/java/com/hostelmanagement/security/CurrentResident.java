package com.hostelmanagement.security;

import com.hostelmanagement.common.ApiException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Resident-portal counterpart of {@link CurrentUser}. */
public final class CurrentResident {

    private CurrentResident() {
    }

    public static ResidentPrincipal get() {
        ResidentPrincipal resident = getOrNull();
        if (resident == null) {
            throw ApiException.unauthorized("Authentication required");
        }
        return resident;
    }

    public static ResidentPrincipal getOrNull() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof ResidentPrincipal resident) {
            return resident;
        }
        return null;
    }

    /**
     * For anything that writes. A checked-out resident keeps read access to their own records for the
     * owner's grace period, but may not raise complaints, give notice or otherwise change state.
     */
    public static ResidentPrincipal requireActive() {
        ResidentPrincipal resident = get();
        if (resident.readOnly()) {
            throw ApiException.forbidden("Your stay has ended, so this is no longer available. "
                    + "You can still see your past invoices and receipts.");
        }
        return resident;
    }
}
