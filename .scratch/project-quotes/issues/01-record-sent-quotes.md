# 01: Record sent Quote Versions

**What to build:** On confirmed portal delivery, record a fixed version and make it visible in the administrator’s consultation history.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Persist the approved Persian Quote Message, amount, Quote Currency, Exchange Rate with source and date when available, Quote Terms, recipient and send time.
- [ ] Delivery and the version record succeed together. Retry the same confirmation without creating another reply or version.
- [ ] Show prior versions after refresh. Draft updates and rate refreshes preserve historical amounts and terms.
- [ ] Keep internal data private to authorized administrators. Existing conversations remain readable and client messages render safely.
