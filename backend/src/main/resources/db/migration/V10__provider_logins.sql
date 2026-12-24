-- Players who came through Steam or Discord may have no email and no password.
ALTER TABLE users MODIFY email VARCHAR(120) NULL;
ALTER TABLE users MODIFY password_hash VARCHAR(100) NULL;
