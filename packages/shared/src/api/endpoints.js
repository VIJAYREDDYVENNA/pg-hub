/**
 * Every backend endpoint, shared by the web and mobile apps. Each app passes in its own HTTP client
 * (an axios instance with its sign-in handling), so this file has no dependencies.
 */
export function createApi(api) {
  const clean = (params) => Object.fromEntries(
    Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 'ALL')
  );
  const get = (url, params) => api.get(url, { params: clean(params) }).then((r) => r.data);
  const post = (url, body, params) => api.post(url, body, { params: clean(params) }).then((r) => r.data);
  const put = (url, body) => api.put(url, body).then((r) => r.data);
  const del = (url) => api.delete(url).then((r) => r.data);
  const upload = (url, file, params) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post(url, fd, { params: clean(params), headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data);
  };

  const authApi = {
    /** The one sign-in for everyone; `identifier` is an e-mail address (staff) or a mobile (resident). */
    signIn: (identifier, password) => post('/auth/sign-in', { identifier, password }),
    login: (email, password) => post('/auth/login', { email, password }),
    logout: (body) => post('/auth/logout', body || {}),
    me: () => get('/auth/me'),
    updateProfile: (body) => put('/auth/me', body),
    forgotPassword: (email) => post('/auth/forgot-password', { email }),
    resetPassword: (token, newPassword) => post('/auth/reset-password', { token, newPassword }),
    changePassword: (currentPassword, newPassword) => post('/auth/change-password', { currentPassword, newPassword }),
  };

  const extraChargeApi = {
    list: (hostelId) => get('/extra-charges', { hostelId }),
    create: (body) => post('/extra-charges', body),
    remove: (id) => del(`/extra-charges/${id}`),
  };

  const dashboardApi = {
    summary: (hostelId) => get('/dashboard/summary', { hostelId }),
    vacancies: (params) => get('/dashboard/vacancies', params),
    activity: (hostelId) => get('/dashboard/activity', { hostelId }),
    search: (q) => get('/search', { q }),
  };

  const hostelApi = {
    list: () => get('/hostels'),
    listPage: (params) => get('/hostels', params),
    get: (id) => get(`/hostels/${id}`),
    create: (body) => post('/hostels', body),
    update: (id, body) => put(`/hostels/${id}`, body),
    remove: (id) => del(`/hostels/${id}`),
    addImage: (id, file) => upload(`/hostels/${id}/images`, file),
    removeImage: (id, imageId) => del(`/hostels/${id}/images/${imageId}`),
    structure: (id) => get(`/hostels/${id}/structure`),
    buildingView: (id, buildingId, floorId) => get(`/hostels/${id}/building-view`, { buildingId, floorId }),
  };

  const buildingApi = {
    list: (hostelId) => get('/buildings', { hostelId }),
    create: (body) => post('/buildings', body),
    update: (id, body) => put(`/buildings/${id}`, body),
    remove: (id) => del(`/buildings/${id}`),
  };

  const floorApi = {
    list: (buildingId) => get('/floors', { buildingId }),
    create: (body) => post('/floors', body),
    update: (id, body) => put(`/floors/${id}`, body),
    remove: (id) => del(`/floors/${id}`),
    saveLayout: (id, body) => put(`/floors/${id}/layout`, body),
    reorder: (buildingId, floorIds) => api.put('/floors/order', { floorIds }, { params: { buildingId } }).then((r) => r.data),
  };

  const roomApi = {
    list: (params) => get('/rooms', params),
    get: (id) => get(`/rooms/${id}`),
    create: (body) => post('/rooms', body),
    /** Adds a whole floor's rooms at once: { floorId, rooms: [...] }. All or nothing. */
    createBulk: (body) => post('/rooms/bulk', body),
    update: (id, body) => put(`/rooms/${id}`, body),
    remove: (id) => del(`/rooms/${id}`),
  };

  const bedApi = {
    create: (body) => post('/beds', body),
    update: (id, body) => put(`/beds/${id}`, body),
    remove: (id) => del(`/beds/${id}`),
  };

  const residentApi = {
    list: (params) => get('/residents', params),
    get: (id) => get(`/residents/${id}`),
    create: (body) => post('/residents', body),
    update: (id, body) => put(`/residents/${id}`, body),
    consent: (id, whatsappOptIn) => put(`/residents/${id}/whatsapp-consent`, { whatsappOptIn }),
    deactivate: (id) => post(`/residents/${id}/deactivate`),
    remove: (id) => del(`/residents/${id}`),
    uploadPhoto: (id, file) => upload(`/residents/${id}/photo`, file),
    uploadDocument: (id, file, category) => upload(`/residents/${id}/documents`, file, { category }),
    portalAccess: (id) => get(`/residents/${id}/portal-access`),
    setPortalAccess: (id, enabled) => put(`/residents/${id}/portal-access`, { enabled }),
    sendAppAccess: (id) => post(`/residents/${id}/portal-access/invite`),
  };

  const admissionApi = {
    list: (params) => get('/admissions', params),
    get: (id) => get(`/admissions/${id}`),
    admit: (body) => post('/admissions', body),
    update: (id, body) => put(`/admissions/${id}`, body),
    checkout: (id, body) => post(`/admissions/${id}/checkout`, body),
    transfer: (id, body) => post(`/admissions/${id}/transfer`, body),
  };



  const invoiceApi = {
    list: (params) => get('/invoices', params),
    get: (id) => get(`/invoices/${id}`),
    create: (body) => post('/invoices', body),
    generateRent: (hostelId) => post('/invoices/generate-rent', null, { hostelId }),
    adjust: (id, body) => post(`/invoices/${id}/adjustments`, body),
    waive: (id, reason) => post(`/invoices/${id}/waive`, { reason }),
    cancel: (id, reason) => post(`/invoices/${id}/cancel`, { reason }),
  };

  /** Online (gateway) collection. `forInvoice` / `forLink` expose the same shape so one PayPanel serves both flows. */
  const onlinePaymentApi = {
    config: () => get('/online-payments/config'),
    attempts: (invoiceId) => get(`/online-payments/invoices/${invoiceId}/attempts`),
    createLink: (invoiceId) => post(`/online-payments/invoices/${invoiceId}/links`),
    settleSimulated: (attemptId, outcome) => post(`/online-payments/mock/attempts/${attemptId}/settle`, null, { outcome }),
    refresh: (attemptId) => post(`/online-payments/attempts/${attemptId}/refresh`),
    forInvoice: (invoiceId) => ({
      createOrder: (amount) => post(`/online-payments/invoices/${invoiceId}/orders`, { amount }),
      confirm: (providerOrderId, fields) => post('/online-payments/confirm', { providerOrderId, fields }),
      refresh: (attemptId) => post(`/online-payments/attempts/${attemptId}/refresh`),
    }),
  };

  const publicPayApi = {
    invoice: (token) => get(`/public/pay/${token}`),
    qrUrl: (token) => `/api/public/pay/${token}/qr`,
    forLink: (token) => ({
      createOrder: (amount) => post(`/public/pay/${token}/orders`, { amount }),
      confirm: (providerOrderId, fields) => post(`/public/pay/${token}/confirm`, { providerOrderId, fields }),
      refresh: (attemptId) => post(`/public/pay/${token}/attempts/${attemptId}/refresh`),
    }),
  };

  const paymentApi = {
    proofs: (status) => get('/payment-proofs', { status }),
    proofFilePath: (id) => `/payment-proofs/${id}/file`,
    approveProof: (id) => post(`/payment-proofs/${id}/approve`),
    rejectProof: (id, note) => post(`/payment-proofs/${id}/reject`, { note }),
    list: (params) => get('/payments', params),
    summary: (hostelId) => get('/payments/summary', { hostelId }),
    get: (id) => get(`/payments/${id}`),
    collect: (body) => post('/payments', body),
    reverse: (id, reason) => post(`/payments/${id}/reverse`, { reason }),
    receipt: (id) => get(`/payments/${id}/receipt`),
    refunds: (params) => get('/payments/refunds', params),
    refund: (body) => post('/payments/refunds', body),
    adjustDeposit: (body) => post('/payments/deposit-adjustments', body),
  };

  const expenseApi = {
    list: (params) => get('/expenses', params),
    byCategory: (params) => get('/expenses/by-category', params),
    create: (body) => post('/expenses', body),
    update: (id, body) => put(`/expenses/${id}`, body),
  };

  const maintenanceApi = {
    list: (params) => get('/maintenance', params),
    get: (id) => get(`/maintenance/${id}`),
    create: (body) => post('/maintenance', body),
    update: (id, body) => put(`/maintenance/${id}`, body),
    changeStatus: (id, body) => post(`/maintenance/${id}/status`, body),
    uploadImage: (id, file) => upload(`/maintenance/${id}/images`, file),
  };

  const staffApi = {
    list: (hostelId) => get('/staff', { hostelId }),
    create: (body) => post('/staff', body),
    update: (id, body) => put(`/staff/${id}`, body),
  };

  const userApi = {
    list: () => get('/users'),
    roles: () => get('/users/roles'),
    permissions: () => get('/users/permissions'),
    create: (body) => post('/users', body),
    update: (id, body) => put(`/users/${id}`, body),
    resetPassword: (id, newPassword) => post(`/users/${id}/reset-password`, { newPassword }),
  };

  const notificationApi = {
    list: (params) => get('/notifications', params),
    unreadCount: () => get('/notifications/unread-count'),
    read: (id) => post(`/notifications/${id}/read`),
    readAll: () => post('/notifications/read-all'),
    preferences: () => get('/notifications/preferences'),
    updatePreferences: (prefs) => put('/notifications/preferences', prefs),
  };

  const announcementApi = {
    list: (params) => get('/announcements', params),
    create: (body) => post('/announcements', body),
  };

  /** Staff view of residents' leaving requests. Approving one feeds the vacancy forecast. */
  const vacateApi = {
    list: (params) => get('/vacate-requests', params),
    approve: (id, body) => post(`/vacate-requests/${id}/approve`, body),
    reject: (id, body) => post(`/vacate-requests/${id}/reject`, body),
  };

  /**
   * The resident app. Named apart from `residentApi` above, which is the staff-side CRUD for resident
   * records — these are the endpoints a signed-in resident calls for themselves.
   */
  const residentPortalApi = {
    requestCode: (mobile) => post('/resident/auth/otp', { mobile }),
    // Development only; 404 when the switch is off, which is how the UI knows to hide the panel.
    devResidents: () => get('/resident/auth/dev/residents'),
    devSignIn: (residentId) => post('/resident/auth/dev/sign-in', { residentId }),
    verifyCode: (challengeId, code) => post('/resident/auth/verify', { challengeId, code }),
    selectProfile: (challengeId, selectionToken, residentId) =>
      post('/resident/auth/select', { challengeId, selectionToken, residentId }),
    logout: (body) => post('/resident/auth/logout', body || {}),

    me: () => get('/resident/me'),
    dashboard: () => get('/resident/dashboard'),
    announcements: (limit) => get('/resident/announcements', { limit }),

    invoices: () => get('/resident/invoices'),
    payments: () => get('/resident/payments'),
    paymentConfig: () => get('/resident/payment-config'),
    attempts: (invoiceId) => get(`/resident/invoices/${invoiceId}/attempts`),
    receiptUrl: (paymentId) => `/resident/payments/${paymentId}/receipt.pdf`,
    // Same shape as onlinePaymentApi.forInvoice and publicPayApi.forLink, so PayPanel is reused as-is.
    forInvoice: (invoiceId) => ({
      createOrder: (amount) => post(`/resident/invoices/${invoiceId}/orders`, { amount }),
      confirm: (providerOrderId, fields) => post('/resident/payments/confirm', { providerOrderId, fields }),
      refresh: (attemptId) => post(`/resident/payments/attempts/${attemptId}/refresh`),
    }),

    // Paying the hostel directly (UPI or bank) and sending a screenshot for staff to check.
    payTo: (invoiceId) => get(`/resident/invoices/${invoiceId}/payment-info`),
    qrPath: (invoiceId) => `/resident/invoices/${invoiceId}/qr`,
    proofs: () => get('/resident/payment-proofs'),
    submitProof: (invoiceId, file, params) => upload(`/resident/invoices/${invoiceId}/proofs`, file, params),

    passwordState: () => get('/resident/password'),
    setPassword: (body) => put('/resident/password', body),

    profile: () => get('/resident/profile'),
    updateProfile: (body) => put('/resident/profile', body),
    uploadPhoto: (file) => upload('/resident/photo', file),
    photoUrl: () => '/api/resident/photo',

    documents: () => get('/resident/documents'),
    documentSummary: () => get('/resident/documents/summary'),
    uploadDocument: (id, file) => upload(`/resident/documents/${id}/file`, file),
    documentFileUrl: (id) => `/resident/documents/${id}/file`,

    complaints: () => get('/resident/complaints'),
    complaint: (id) => get(`/resident/complaints/${id}`),
    raiseComplaint: (body) => post('/resident/complaints', body),

    vacateRequests: () => get('/resident/vacate-requests'),

    // Paged forms of the lists above: { content, page, size, totalElements, totalPages }.
    invoicesPage: (params) => get('/resident/invoices', params),
    paymentsPage: (params) => get('/resident/payments', params),
    complaintsPage: (params) => get('/resident/complaints', params),
    documentsPage: (params) => get('/resident/documents', params),
    announcementsPage: (params) => get('/resident/announcements', params),
    vacateRequestsPage: (params) => get('/resident/vacate-requests', params),
    giveNotice: (body) => post('/resident/vacate-requests', body),
    withdrawNotice: (id) => post(`/resident/vacate-requests/${id}/withdraw`),

    // The app's inbox, and the phones that receive push messages.
    notificationsPage: (params) => get('/resident/notifications', params),
    unreadNotifications: () => get('/resident/notifications/unread-count'),
    markNotificationRead: (id) => post(`/resident/notifications/${id}/read`),
    markAllNotificationsRead: () => post('/resident/notifications/read-all'),
    registerDevice: (token, platform) => post('/resident/devices', { token, platform }),
    removeDevice: (token) => api.delete('/resident/devices', { data: { token } }).then((r) => r.data),
  };

  /** Staff side: what has been asked of a resident, and what has arrived. */
  const documentRequestApi = {
    list: (params) => get('/document-requests', params),
    summary: (hostelId) => get('/document-requests/summary', { hostelId }),
    raise: (body) => post('/document-requests', body),
    cancel: (id) => post(`/document-requests/${id}/cancel`),
  };

  /** The owner's reusable required-documents checklist. */
  const documentRequirementApi = {
    list: (hostelId) => get('/document-requirements', { hostelId }),
    create: (body) => post('/document-requirements', body),
    update: (id, body) => put(`/document-requirements/${id}`, body),
    retire: (id) => post(`/document-requirements/${id}/retire`),
    restore: (id) => post(`/document-requirements/${id}/restore`),
  };

  const whatsappApi = {
    status: () => get('/whatsapp/status'),
    messages: (params) => get('/whatsapp/messages', params),
    send: (body) => post('/whatsapp/send', body),
    invoiceReminder: (invoiceId) => post(`/whatsapp/invoice-reminders/${invoiceId}`),
    bulkReminders: (hostelId, includeDueToday) => post('/whatsapp/bulk-reminders', null, { hostelId, includeDueToday }),
    templates: () => get('/whatsapp/templates'),
    saveTemplate: (code, body) => put(`/whatsapp/templates/${code}`, body),
  };

  const settingsApi = {
    get: () => get('/owners/settings'),
    update: (body) => put('/owners/settings', body),
    auditLogs: (params) => get('/audit-logs', params),
  };

  /** Platform administration (SUPER_ADMIN only; enforced by the backend). */
  const adminApi = {
    dashboard: () => get('/admin/dashboard'),
    owners: () => get('/admin/owners'),
    owner: (id) => get(`/admin/owners/${id}`),
    createOwner: (body) => post('/admin/owners', body),
    updateOwner: (id, body) => put(`/admin/owners/${id}`, body),
    setOwnerStatus: (id, status, reason) => put(`/admin/owners/${id}/status`, { status, reason }),
    resetOwnerPassword: (id, newPassword) => post(`/admin/owners/${id}/reset-password`, { newPassword }),
    hostels: () => get('/admin/hostels'),
    // Managing an owner's hostels from the platform side, so a new owner can be set up ready to use.
    ownerHostels: (ownerId) => get(`/admin/owners/${ownerId}/hostels`),
    createHostel: (ownerId, body) => post(`/admin/owners/${ownerId}/hostels`, body),
    hostel: (id) => get(`/admin/hostels/${id}`),
    updateHostel: (id, body) => put(`/admin/hostels/${id}`, body),
    removeHostel: (id) => del(`/admin/hostels/${id}`),
    addHostelImage: (id, file) => upload(`/admin/hostels/${id}/images`, file),
    removeHostelImage: (id, imageId) => del(`/admin/hostels/${id}/images/${imageId}`),
    activity: (params) => get('/admin/activity', params),
    settings: () => get('/admin/settings'),
    saveSettings: (body) => put('/admin/settings', body),
    plans: () => get('/admin/plans'),
    planFeatures: () => get('/admin/plans/features'),
    createPlan: (body) => post('/admin/plans', body),
    updatePlan: (id, body) => put(`/admin/plans/${id}`, body),
    setPlanStatus: (id, status) => put(`/admin/plans/${id}/status`, { status }),
    ownerSubscription: (ownerId) => get(`/admin/owners/${ownerId}/subscription`),
    updateOwnerSubscription: (ownerId, body) => put(`/admin/owners/${ownerId}/subscription`, body),
    recordSubscriptionPayment: (ownerId, body) => post(`/admin/owners/${ownerId}/subscription/payments`, body),
  };

  /** The signed-in owner's or manager's own plan, limits and usage. */
  const subscriptionApi = {
    mine: () => get('/subscription'),
  };

  /** Enquiries (leads) and bed reservations. */
  const enquiryApi = {
    list: (params) => get('/enquiries', params),
    get: (id) => get(`/enquiries/${id}`),
    create: (body) => post('/enquiries', body),
    update: (id, body) => put(`/enquiries/${id}`, body),
    convert: (id, hostelId) => post(`/enquiries/${id}/convert`, { hostelId }),
  };

  const bookingApi = {
    list: (params) => get('/bookings', params),
    create: (body) => post('/bookings', body),
    cancel: (id, reason) => post(`/bookings/${id}/cancel`, { reason }),
  };

  /** How an owner accepts rent. Omit hostelId for the owner default. */
  const paymentMethodApi = {
    get: (hostelId) => get('/payment-settings', { hostelId }),
    update: (hostelId, body) => api.put('/payment-settings', body, { params: clean({ hostelId }) }).then((r) => r.data),
    removeOverride: (hostelId) => api.delete('/payment-settings', { params: clean({ hostelId }) }).then((r) => r.data),
    uploadQr: (hostelId, file) => upload('/payment-settings/qr', file, { hostelId }),
    removeQr: (hostelId) => api.delete('/payment-settings/qr', { params: clean({ hostelId }) }).then((r) => r.data),
    instructions: (hostelId) => get('/payment-settings/instructions', { hostelId }),
  };

  return {
    authApi,
    dashboardApi,
    extraChargeApi,
    hostelApi,
    buildingApi,
    floorApi,
    roomApi,
    bedApi,
    residentApi,
    admissionApi,
    invoiceApi,
    onlinePaymentApi,
    publicPayApi,
    paymentApi,
    expenseApi,
    maintenanceApi,
    staffApi,
    userApi,
    notificationApi,
    announcementApi,
    vacateApi,
    residentPortalApi,
    documentRequestApi,
    documentRequirementApi,
    whatsappApi,
    settingsApi,
    adminApi,
    subscriptionApi,
    enquiryApi,
    bookingApi,
    paymentMethodApi,
  };
}
