-- The message behind the "App access" button: where a resident signs in.
-- It must not end in a variable (Meta rejects that).
INSERT INTO notification_templates (owner_id, code, name, channel, body, provider_template, language_code, active, created_at, updated_at) VALUES
 (NULL, 'APP_ACCESS', 'App access', 'WHATSAPP',
  'Hi {{residentName}}, you can now see your stay, bills and payments for {{hostelName}} here: {{link}} . Sign in with your mobile number and the one-time code we send you. Thank you.',
  'app_access', 'en', TRUE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));
