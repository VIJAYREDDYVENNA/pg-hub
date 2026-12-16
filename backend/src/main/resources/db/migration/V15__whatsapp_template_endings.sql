-- Meta rejects template bodies that end in a variable. Placeholder order is unchanged, so the code fills them as before.
-- Only the system defaults (owner_id NULL) change; owners' own versions are left alone.
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'Welcome to {{hostelName}}, {{residentName}}! Your admission is confirmed from {{admissionDate}}. Room {{roomNumber}}, Bed {{bedLabel}}. Monthly rent: Rs. {{amount}}. We are happy to have you with us.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'ADMISSION_CONFIRMATION';
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'Hi {{residentName}}, your payment of Rs. {{amount}} for {{hostelName}} was due on {{dueDate}} and is now overdue. Please pay at the earliest. Invoice: {{invoiceNumber}}. Thank you.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'OVERDUE_NOTICE';
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'Hi {{residentName}}, we have received Rs. {{amount}} on {{paymentDate}} via {{method}}. Receipt no: {{receiptNumber}}. Thank you for staying with {{hostelName}}. Please keep this message for your records.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'PAYMENT_CONFIRMATION';
