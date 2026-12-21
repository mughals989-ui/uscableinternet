# Phone Web Push troubleshooting

This change makes each enrollment step visible in the CRM and reports actionable errors for unsupported browsers, notification permission, Cloudflare Access authorization, network failures, and push API responses.

## Device instructions
Use current Chrome on Android at https://uscableinternet.com/admin/stats/ (not the Android WebView app or an embedded browser). Allow notifications when prompted. Then use Send test alert.

## Validation and safety
- Static client-side JavaScript only; no API/Worker, D1, migration, secrets, Cloudflare configuration, or customer data changes.
- Cache-busts the updated script so the browser fetches the new diagnostics.
- Actual delivery still depends on the browser's push provider, OS notification settings, and existing Cloudflare VAPID private key.
