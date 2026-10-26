---
name: Member directory visibility
description: Product rules for showing member names, owned totals, itemized collections, and contact details.
---

Every signed-in collector can see each registered member's display name and total number of owned bucket designs. The individual owned-bucket list and wishlist remain controlled by the member's collection-sharing setting; email and phone remain controlled separately by contact-sharing opt-in.

**Why:** the owner explicitly asked for all members and their collection totals to appear in the Collectors directory.

**How to apply:** Include every completed collector profile in the signed-in directory and calculate owned totals across grouped designs. Do not expose private item lists, wishlist counts, or contact details when the corresponding setting is off.

Rankings are a separate, opt-in-only view: exclude non-sharing members entirely, including their identities and counts. A non-sharing viewer may see their own private rank/count, compared only with sharing collectors, not other private members.

**Why:** The owner explicitly required collection-sharing consent for leaderboard participation while retaining private self-comparison. The earlier directory rule remains unchanged.

**How to apply:** Filter ranking participants on the server. Never include other private members in ranking positions or aggregates; label the comparison as shared collections. Member profiles should open on ISO / Wish List, with Collection secondary, and neither tab visible to other members without sharing consent.
