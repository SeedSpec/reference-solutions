# Data Hygiene Policy

1. **No credentials in output**: Strip `Bearer ...`, `pat-...`, `xoxb-...`, and query-string secret parameters from every error message and audit log.
2. **No raw CRM record dumps**: Briefings report the aggregate metric, sample count, local reporting date, and timezone—never individual customer emails, phone numbers, or deal notes.
3. **HTTPS-only authorized links**: Only attach dashboard URLs with `https://` scheme and `authorized: true` metadata.
