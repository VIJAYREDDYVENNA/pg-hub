/** What to tell staff after sending a resident the sign-in link. */
export function inviteResult(result) {
  if (result?.status === 'SKIPPED_NO_CONSENT') {
    return { ok: false, message: 'App access is on, but nothing was sent: this resident has not agreed to WhatsApp messages.' };
  }
  if (result?.status === 'FAILED') {
    return { ok: false, message: `App access is on, but the message failed: ${result.error || 'unknown error'}` };
  }
  return { ok: true, message: 'App access is on. The sign-in link was sent on WhatsApp.' };
}
