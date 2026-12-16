-- Say plainly that the payment succeeded, and thank the resident. Placeholder order is unchanged.
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'Hi {{residentName}}, your payment of Rs. {{amount}} was received successfully on {{paymentDate}} via {{method}}. Receipt no: {{receiptNumber}}. Thank you for your payment and for staying with {{hostelName}}. Please keep this message for your records.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'PAYMENT_CONFIRMATION';
