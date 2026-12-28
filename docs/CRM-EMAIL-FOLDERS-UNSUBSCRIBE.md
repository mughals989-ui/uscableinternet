# CRM Email Center — folders and unsubscribe controls

## Scope
- Provide Inbox, Sent, Archived, Spam, Trash, and All mail views.
- Move messages between folders without immediately destroying them; permanent deletion is available from Trash.
- Add an explicit sender unsubscribe action in the message detail view.
- Apply Brevo's contact-level email blacklist when the contact exists, keep a local suppression ledger, remove the address from CRM marketing lists, and set matching lead consent to false.
- Exclude suppressed addresses from later CSV imports and Brevo list syncs; mark still-pending campaign recipients suppressed.

## Safety
- No marketing email is sent by viewing, moving, or unsubscribing from a message.
- Existing campaign unsubscribe links remain required.
- An unsubscribe is treated as a durable opt-out; re-importing the same address does not restore consent.
- A campaign recipient already in-flight at the time of opt-out may already be processing; pending recipients are suppressed immediately.
- The migration is additive and does not delete existing messages or contact records.

## Deployment
- The Worker migration and Worker deployment are production changes and require explicit approval under the CRM runbook.
- GitHub Pages deployment follows the main-branch workflow after merge.
