# Owner member account controls

In **Owner Dashboard → Collector roster**, search members and choose **Manage** to edit their name, phone, or account type (Collector or Shopper/Reseller). Members also choose their own type in Account settings; this never grants admin access. Only the two approved owner accounts have admin access.

- A missing historical type remains unset until explicitly chosen.
- An existing Admirer selection is preserved, not silently reclassified; it is not offered as a new selection.
- Suspension requires a reason and confirmation. Restoration unchecks **Keep suspended**.
- Suspension blocks member APIs, including existing sessions; the visible access gate refreshes every 15 seconds.
- Suspension does **not** delete collections or listings, pause listings, cancel orders, or issue refunds. Existing order issues need separate owner handling.
- Owner accounts and the signed-in owner cannot be suspended through these controls.
- Stale changes are rejected rather than overwriting a newer owner/member edit. Reload and review before retrying.
- Privacy preferences, group confirmation, signed agreements, payments, and owner privileges are not editable here.
- Changes retain the owner identity and changed field names in a server-side audit record.

## Sign-in assistance

**Sign-in help** looks up the current verified sign-in email and provides instructions to copy or open in an email draft. Nothing is sent automatically and no password is exposed or set.

Members can open **Account → Sign-in & security → Manage email & password** for the authentication provider's verified email/password controls. Social sign-in accounts should recover passwords through their provider. The Account page synchronizes the member's verified primary email back to their app profile; the server never accepts a browser-supplied replacement email or target account. Conflicting existing profile emails are rejected without merging accounts.

## Verification and publishing

Development verification includes real PostgreSQL-backed route tests for authorization, protected owners, editing, stale-write rejection, suspension/restoration, verified email synchronization, and sign-in assistance. Component tests cover the owner editor and suspension gate. A browser checked the actual roster/editor component on desktop and mobile against isolated fixture responses; it did not modify real members or exercise Clerk email/password recovery.

Publish the app update and the additive `member_account_controls` / `member_account_audit` schema changes together through the normal publishing process. No production member data is copied from development.
