# 07: Offer optional package add-ons

**What to build:** Offer separately priced add-ons for a package and show the client the total before confirming acceptance.

**Blocked by:** 06 (Offer two selectable project packages)

**Status:** ready-for-agent

- [ ] Show the add-ons and their amounts in the sent Quote Version. An offer with no add-ons follows the existing flow.
- [ ] Allow choosing applicable add-ons and compute the total server-side from the immutable version.
- [ ] Record the selected add-ons and total with the response. Reject add-ons outside the selected package.
