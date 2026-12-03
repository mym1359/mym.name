# Project quotes for MYM consulting

Status: ready-for-agent

## Problem Statement

I prepare quotes for applied AI consulting projects from clients in several countries. For every request, I have to work out the hours, convert a dollar estimate into the client's preferred currency and write a Persian response. I need a repeatable way to do that while keeping judgment over scope, pricing and what the client receives.

## Solution

Use the existing MYM consultation portal to receive project briefs and the private admin workspace to turn them into quotes. For a project received elsewhere, start a manual estimate in the same workspace. Start from editable service templates or analyze the brief in the browser to suggest service types, explicit quantities and features. Review and confirm the suggested scope before it changes the estimate. Combine their hour ranges at the USD 30 Base Rate, select a Quote Currency and review the converted Price Range. Choose an amount with the range as a guide, review the Persian Quote Message and copy it or explicitly send it in the linked conversation.

## User Stories

1. As a client, I want to submit a Consultation Request through my existing account, so that I can start a project conversation with MYM.
2. As a client, I want to provide a subject and describe the work in my own words, so that I can explain a bespoke project.
3. As a client, I want to optionally select a project type, so that MYM can start with an appropriate estimate.
4. As a client, I want to optionally provide my country, so that MYM can start with a suitable Quote Currency.
5. As a client, I want to use the existing portal in Persian or English, so that I can complete the form in the language I use on the site.
6. As a client, I want to read a Quote Message in the conversation where I requested it, so that I can review it alongside the project brief.
7. As a client, I want to see the amount, currency and scope MYM approved, so that I can decide whether to proceed.
8. As a client, I want my conversation to be accessible only to authorized participants, so that I can discuss my project privately.
9. As a MYM administrator, I want to estimate a request from its conversation, so that I can reuse the subject and client messages.
10. As a MYM administrator, I want to start a manual estimate for an off-site inquiry, so that email, messaging and meeting leads use the same workflow.
11. As a MYM administrator, I want to review and adjust the brief before estimating, so that the estimate reflects the scope I intend to quote.
12. As a MYM administrator, I want templates for websites, chatbots, AI agents, multi-agent systems, AI video, content strategy and workflow automation, so that I can start common projects quickly.
13. As a MYM administrator, I want a custom project template, so that I can estimate services outside those categories.
14. As a MYM administrator, I want Narhdesk to suggest multiple services from the brief, so that I can scope common projects quickly.
15. As a MYM administrator, I want analysis to run in my browser, so that the brief stays on my device during analysis.
16. As a MYM administrator, I want templates and manual editing when the brief is incomplete, so that I can supply the missing details.
17. As a MYM administrator, I want to add, remove and rename Work Items, so that I can match the actual deliverables.
18. As a MYM administrator, I want to edit the minimum and maximum hours for each Work Item, so that my estimate reflects the uncertainty in the scope.
19. As a MYM administrator, I want invalid hour ranges to prevent pricing, so that I catch reversed bounds and missing inputs before preparing a proposal.
20. As a MYM administrator, I want the total hours and USD Price Range calculated at USD 30 per hour, so that estimates have a consistent basis.
21. As a MYM administrator, I want the client's selected country to suggest a Quote Currency, so that I spend less time setting up each estimate.
22. As a MYM administrator, I want to override the suggested Quote Currency, so that I can honor the client's billing preference.
23. As a MYM administrator, I want to see an available reference Exchange Rate and its date, so that I know which rate was used.
24. As a MYM administrator, I want to enter an Exchange Rate manually, including for toman or rial, so that I can quote when a reference rate is unavailable or unsuitable.
25. As a MYM administrator, I want to enter numbers with Persian or Latin digits, so that I can type or paste amounts naturally.
26. As a MYM administrator, I want to see the USD and converted ranges together, so that I can check how conversion affects the offer.
27. As a MYM administrator, I want to note the client's budget and prior relationship, so that I can weigh them when choosing the price.
28. As a MYM administrator, I want to select an amount with guidance from the Price Range, so that I retain final pricing judgment.
29. As a MYM administrator, I want invalid amounts and unsupported currency precision caught before drafting, so that I can avoid sending a mistaken amount.
30. As a MYM administrator, I want a generated Persian Quote Message with project name, scope, amount and currency, so that I can prepare a reply quickly.
31. As a MYM administrator, I want to edit the Quote Message, so that I can adapt its wording to the client.
32. As a MYM administrator, I want a changed estimate or amount to require a fresh Quote Message, so that the copied or sent message matches the intended estimate.
33. As a MYM administrator, I want to copy the Quote Message, so that I can respond through another channel.
34. As a MYM administrator, I want to confirm sending a linked Quote Message, so that a draft cannot be delivered by accident.
35. As a MYM administrator, I want a delivery retry to reuse the same message identity, so that a transient failure cannot create a duplicate reply.
36. As a MYM administrator, I want to be able to copy a draft for a closed conversation, so that I can still use it when the portal does not accept replies.
37. As a MYM administrator, I want to reopen a draft while the admin page remains open, so that I can switch between requests without losing my work.
38. As a MYM administrator, I want to reset the manual draft when starting a different off-site project, so that I can reuse the estimator.
39. As a MYM administrator, I want the estimate form to fit a phone, so that I can prepare an offer away from my desk.
40. As a MYM administrator, I want to include a delivery schedule and revision allowance in the Quote Terms, so that the client can understand the effort and timeline covered by the price.
41. As a MYM administrator, I want to record assumptions and exclusions, so that the client can see which prerequisites and boundaries the offer depends on.
42. As a MYM administrator, I want to include a validity date in the Persian message, so that the client knows how long the offer is available.
43. As a MYM administrator, I want to save a private Quote Draft and recover it after signing in again, so that I can continue the estimate from another device.
44. As a MYM administrator, I want linked drafts to reopen from the consultation and recent manual drafts to appear in the manual estimate picker, so that I can find the right project.
45. As a MYM administrator, I want a stale save to be rejected without deleting local edits, so that a second tab or device cannot silently replace newer work.

## Implementation Decisions

- Reuse the existing consultation portal and admin workspace described in ADR 0001. Both site languages use the same workflow and the same access rules. The Quote Message is generated in Persian in either locale.
- Add optional country and service choices to the existing request form. Store them with the original message through the existing request interface. Requests created before quoting retain their existing behavior and can be supplemented in the admin workspace.
- An Effort Estimate contains one to twelve editable Work Items. Each has a title and an ordered pair of nonnegative hours. At least one item must have positive maximum hours.
- Calculate the base USD Price Range by multiplying the sum of the minimum hours and the sum of the maximum hours by the USD 30 Base Rate. For a CAD quote at CAD 1.40 per USD, 20 to 35 hours gives USD 600 to 1,050 and CAD 840 to 1,470.
- Country supplies the default Quote Currency. Default to USD when no country is selected. Iran defaults to toman. Budget and relationship are private inputs for the administrator's judgment. The arithmetic uses work hours, the Base Rate and the Exchange Rate.
- Show a dated Frankfurter reference rate when available. Allow a manual rate in units of the Quote Currency per USD. USD uses a rate of one. Toman and rial use manual rates. Respect the target currency's precision and round converted bounds outward.
- Narhdesk analyzes common Persian and English phrases locally. It stages service types, explicit quantities and common features for review. Unspecified quantities require manual entry. Applying the reviewed scope creates a Work Item per service. The administrator can edit its hours.
- Require a valid project name and a positive, currency-valid amount before generating a Quote Message. Changes to price-relevant inputs or the Quote Terms mark a generated message stale until regenerated. Show a notice for amounts outside the Price Range.
- Allow a delivery schedule, a revision allowance from zero to 99, assumptions, exclusions and a validity date. Only populated Quote Terms appear in the message. The validity date is selected in the Gregorian calendar and rendered in Persian using the Solar Hijri calendar. Validity is communicated as text in the offer.
- Reference rate requests use the verified Supabase administrator session. An unsaved Quote Draft stays in the open page. The administrator can save it to owner-only storage with row-level authorization. Linked requests have one draft per administrator and manual projects have independently selectable drafts. Updates verify the saved revision. A portal reply uses the existing consultation message operation. For a previously saved draft, the reply identifier is recorded before sending so a retry can safely reuse it.
- Copy works for any current draft. Portal delivery requires an open linked conversation and a separate confirmation. The client sees the confirmed text as an ordinary reply.

## Testing Decisions

- Use the client portal and admin workspace flow as the primary acceptance boundary. In a mobile browser, submit a client request with country and service, open it as an administrator, review and apply the suggested services, convert the range, select a Quote and confirm delivery. Check that the client sees exactly the approved text and that opening the confirmation alone creates no reply.
- At the same boundary, check the manual estimate with a toman rate, Persian digits, message copying and prevention of copying a stale message. Use isolated client and administrator identities and synthetic project descriptions.
- Use the quote API’s HTTP contract to verify authorization and dated exchange rates. Verify that the API rejects the legacy external estimate action.
- Use the pricing module’s input and output contract for currency precision, range calculation, localized numbers, template coverage, backward-compatible request parsing and conditional rendering of Quote Terms. Check the zero-revisions case and localized validity date.
- Use existing PostgreSQL workspace tests for consultation visibility, reply permission, idempotency and closed conversations. Retain existing site build and bilingual route checks.

## Out of Scope

- Country-based price multipliers and automatic discounts based on client budget or relationship.
- Self-service instant quotes and automatic delivery by email, SMS or external messaging apps.
- Payments, invoicing, tax calculation and contracts.
- Immutable sent quote versions, quote acceptance and decline, and historical analytics.

## Further Notes

- This spec records the workflow already released to the existing site. The triage status describes the completeness of this specification.
- The initial release passed the site build and 30 automated tests. A Chromium acceptance run used test data and mocked service responses to exercise estimates, rates, confirmed replies and copying. Production checks verified the deployed admin and portal routes and rejection of requests without a valid session. The authenticated production flow was not exercised.
- [Released code](https://github.com/mym1359/mym.name/commit/f2a31df9fa799d9c0d1f496c65976c67052366d6)
- [Product benchmark and follow-up options](./research.md)
