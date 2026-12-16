-- Wording Meta accepts: more fixed text around the variables, and no "one-time code" in a utility message.
-- Placeholder order is unchanged, so the code fills them as before. Owners' own versions are left alone.
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'Hi {{residentName}}, you can now see your stay, bills and payments for {{hostelName}} here: {{link}} . Open the link and use your registered mobile number to view your account details. Thank you.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'APP_ACCESS';
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'Hi {{residentName}}, this is an update on your maintenance request "{{title}}" raised at {{hostelName}}. The current status of your request is now {{status}}. Please contact the hostel office if you need any more help. Thank you.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'MAINTENANCE_UPDATE';
UPDATE notification_templates SET updated_at = UTC_TIMESTAMP(6),
    body = 'This is an important announcement from your hostel, {{hostelName}}, for all of our current residents. The subject of this announcement is {{title}}. Here are the full details for you: {{message}}. Please contact the hostel office if you have any questions. Thank you.'
    WHERE owner_id IS NULL AND channel = 'WHATSAPP' AND code = 'ANNOUNCEMENT';
