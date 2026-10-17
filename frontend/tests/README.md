# World search (#134)

## Scope

- `/search` searches worlds using the existing authenticated `GET /worlds` API.
- Keywords match world names or tags. Genre is an exact match; the single tag/theme field matches the endpoint's tag-or-genre filter.
- Tag suggestions reuse the creation form's 12 existing presets. Custom text is still accepted; these suggestions are not a complete database tag directory.
- The main keyword field offers typed autocomplete after a 250 ms pause. It samples the first 12 accessible API results, extracts matching names and full tags, deduplicates them by type, ranks exact/prefix matches first, and shows at most eight options. It does not use AI, invent names, or claim to list the whole database. A tag-only match can suggest `High Magic`, but not an unrelated world name such as `123` for `h`.
- Selecting a keyword suggestion searches that text while retaining the current filters/sort and returning to page one. Enter without an active option searches the typed text; Escape/Tab dismiss. The page header's separate search box is unchanged. Pending/failed autocomplete requests cannot replace submitted results or prevent a normal search.
- Keyword results explain literal name/tag matches below the card without requiring hover. The explanation examines all tags, including those outside the card's three-tag preview. It never filters, reorders, or removes API results. SQL wildcard/escape queries (`%`, `_`, `\`) and database-specific case folding are left to the API; no specific local explanation is invented when it cannot be determined.
- Search conditions, sorting, and page number are stored in the URL. Changing conditions resets to page one.
- Twelve cards are shown per page; a thirteenth API row determines whether Next is available. The API does not return a total result count.
- Header search opens `/search` except on Liked/Recent, where the existing collection-scoped search remains intact.
- No backend, database, authentication, or permission rules are changed. This does not add entity/user search.

## Automated checks

From `frontend/` (tested with Node.js 24):

```sh
node --test tests/worldSearch.test.mjs tests/worldSearchSuggestions.test.mjs
npx eslint src/Pages/search.tsx src/utils/worldSearch.ts src/utils/worldSearchSuggestions.ts src/Components/World/WorldSearchAutocomplete.tsx src/Components/Form/TagInput.tsx src/Components/World/worldConstants.ts src/Components/Layout/MainLayout.tsx src/App.tsx
npm run build
```

The 20 unit tests cover URL parsing, Unicode/reserved characters, filter/sort mapping, pagination boundaries, authenticated requests, response normalization, invalid responses, HTTP/network errors, cancellation, and the PR #141 match explanations. New cases cover name/tag-only/combined matches, a matching fourth tag, blank or unexplained keywords, SQL wildcard/escape queries, preset/custom tags, and preserving API rows/order/lookahead. They use mocked responses, not a real database.

Another 14 unit tests cover autocomplete extraction/ranking/deduplication, the eight-item cap, tags outside the three-tag preview, Unicode/literal matching, empty queries, authenticated scoped first-page requests, sampling limits, errors, and cancellation before/during/after fetch. Total: 34 tests. Candidate filtering is display-only and is deliberately not a replacement for the backend's actual result filtering.

The one-line keyboard fix in `WorldCard.tsx` stops Enter/Space on the nested Like button from opening the world. Linting that shared file reports two pre-existing `react-hooks/set-state-in-effect` errors at its prop synchronization effects; the same errors were reproduced from `origin/main`. They are not introduced or suppressed by this change. The production build also retains its large-bundle warning.

## Manual acceptance checklist

Run the frontend against the team's configured backend (`VITE_API_URL`). A guest session must be established through the existing login page; no session should display the sign-in/guest prompt.

1. From Home, search for a known world name and a known tag. Confirm the destination is `/search` and results match the backend response.
2. Combine keyword, exact genre, and tag/theme. Try Unicode and `&` in a name/tag. Clear filters, then verify only the keyword/sort remain.
3. Change each sort option. Use at least 25 accessible worlds to check pages 1, 2, and 3; confirm there is no Next button after the final page and new filters reset to page 1.
4. Refresh, go Back/Forward, or open a copied search URL. Applied fields, sort, and page should be restored.
5. Try no results and a page beyond the available results. Confirm the clear-search or first-page recovery link works.
6. Simulate API failure/offline, then restore it and retry. A 401 should show a session-expired message, not “no results”.
7. Slow one search request and submit a different query before it finishes. Only the latest query's results should remain.
8. Use the keyboard: Enter on a card opens its world; Enter/Space on Like only toggles the like. Test guest Like shows the existing sign-in message.
9. At 320px, 375px, 768px, and desktop widths, confirm no horizontal overflow, reachable search controls, and that the mobile search icon closes an open menu.
10. Verify header searches on Liked/Recent stay in those collections.
11. With real accounts, compare a guest, a world owner, an invited viewer, and an unrelated signed-in user. Verify a private world appears only for authorized accounts and deleted/inaccessible worlds are not returned. Switch/logout while a request is pending and confirm old results disappear.
12. Choose a suggested tag and submit. Then enter a custom tag (including `&`), refresh, go Back, and clear filters. Confirm values and exact matching are preserved. Verify the creation form retains its original preset labels and ordering.
13. Search `h` and `H` using synthetic worlds: `Haven` with no matching tag, `123` with `High Magic`, and `Plain World` with only `Magic`. The first two should match with the appropriate explanation; the third should not. Repeat with `High Magic` as the fourth tag and confirm its explanation is visible without hover, including on mobile.
14. For the reviewer's actual nine results, inspect the listing request (`name=h`) and the returned current names/full tags. A name without `h` is not by itself a bug. If neither name nor any tag matches, investigate the deployed API/version; do not conceal the discrepancy by filtering results in the frontend.
15. In the main keyword field type `h`, `ma`, and a known Unicode name. Confirm relevant World/Tag options appear before submission. Select by mouse/touch and by Up/Down then Enter; confirm the selected string is searched. Enter without a selected option must search the raw text. Escape keeps the text; Tab leaves normally. Confirm no automatic submission occurs while committing IME input.
16. Rapidly change the keyword with a throttled API; stale suggestions must disappear immediately, and delayed responses must not replace the newest options. Clear, blur, Escape, navigate Back/Forward, or change accounts during a request and verify the popup stays closed/no prior-account options remain. No session or empty input must not request suggestions.
17. Fail only the autocomplete request. The existing submitted results must remain visible, with normal search submission still working. Test narrow screens, long option text, list scrolling, and keyboard focus/active-option announcement using a screen reader. The keyboard model follows the [WAI-ARIA editable combobox with manual selection](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/).

## Local verification boundary

The frontend build, 34 search/autocomplete unit tests, and targeted search/layout/form/constants lint passed. The 17 existing backend `GetWorldsEndpointTest` cases also passed (mocked database/SQL-construction tests; their mocked rows do not establish real PostgreSQL result relevance).

Browser flows were exercised against an isolated local sample-data API, including filters, pagination, sorting, reload/back, error retry, missing/expired sessions, guest entry, request cancellation, responsive layout, and keyboard navigation. The sample API is outside the Git worktree and is not shipped. These checks do **not** replace item 11 or full integration against the team's real database and permissions.

For the PR #141 feedback, the local browser recheck additionally passed preset/custom tag submission, reload/back, filter reset from page two, uppercase queries, tag-only/combined explanations, a fourth-tag match, disappearance of stale explanations, and no horizontal overflow at 320, 375, 768, and 1440 pixels. These are synthetic fixtures, not the reviewer's actual worlds. This machine has no isolated PostgreSQL runtime or configured team backend for the review response; actual SQL filtering and item 14 remain unverified.

Autocomplete was checked in Chromium with the same isolated synthetic API: relevant/deduplicated options, immediate removal of stale options, mouse selection, Up/Down/Enter/Escape/Tab, free text/no-options submission, filter/sort preservation, page reset, four viewport widths, 250 ms debounce, deliberately delayed responses, injected autocomplete failure, missing-session suppression, and touch-context tap selection all passed. Synthetic composition events also passed the IME guard checks; this does not substitute for a real OS input-method or screen-reader acceptance test. The expected injected HTTP 500/401 console entries are test failures by design, not unexpected application errors.


## Linear version editing

Run `node --test tests/*.test.mjs`, `npm run build`, and `npm run lint` from `frontend/`.

`versioning.test.mjs` exercises real frontend request/loading/save helpers with mocked HTTP responses. It checks exact `If-Match` propagation, no automatic conflict retries, uncertain save outcomes, coherent entity/relationship snapshots, first-save draft creation, discarded draft-only entities, revoked permissions, pagination races, and token chaining after a separately committed release or notes update. `apiCache.test.mjs` also checks that old persisted snapshot entries cannot mask current content or permissions.

Browser acceptance against the migrated backend:

1. As owner with no draft, amend the release, then create a named release. Confirm history stays linear. Repeat from both world and entity forms.
2. As collaborator with no draft, open an entity/world editor. Confirm no draft appears until saving; the first save opens the pending preview. As owner, open the same editor and confirm release creation is unavailable while pending exists.
3. Open the same editor in two tabs. Save one, then save the other. The second form must keep its input, explain the conflict, and require reviewing/reloading rather than silently resubmit.
4. Review a draft, edit it from another tab, then approve or discard from the old review. Confirm the action is refused and reloading the diff requires a new decision.
5. Create a draft-only entity, discard the draft, and return to its old editor/link. It must fail to load or save; it must not restore the entity in the release. A draft with no remaining changes can be discarded but cannot be approved.
6. As owner, open a historical version and revert with no draft. Start a draft in another tab before confirming and verify the revert fails. Collaborators/viewers must have no revert action.
7. From an entity form, create a named release and provoke an entity validation failure. Confirm the release's partial success is displayed and retrying the corrected entry does not create another release.
8. Preview the release while a draft exists, then attempt entity deletion. The dialog must direct the editor to preview the draft first. Deleting in the draft leaves the public release unchanged until approval.

These browser acceptance steps are documented for testing with real sessions; the automated suite does not simulate the browser or real database.
