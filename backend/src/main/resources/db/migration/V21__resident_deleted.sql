-- A vacated resident can be deleted from the lists. The row stays, so bills and receipts keep their name.
ALTER TABLE residents ADD COLUMN deleted_at TIMESTAMP(6) NULL;
