# World search (#134)

## Scope

- `/search` searches worlds using the existing authenticated `GET /worlds` API.
- Keywords match world names or tags. Genre is an exact match; the single tag/theme field matches the endpoint's tag-or-genre filter.
- Search conditions, sorting, and page number are stored in the URL. Changing conditions resets to page one.
- Twelve cards are shown per page; a thirteenth API row determines whether Next is available. The API does not return a total result count.
- Header search opens `/search` except on Liked/Recent, where the existing collection-scoped search remains intact.
- No backend, database, authentication, or permission rules are changed. This does not add entity/user search.

## Automated checks

From `frontend/` (tested with Node.js 24):

```sh
node --test tests/worldSearch.test.mjs
npx eslint src/Pages/search.tsx src/utils/worldSearch.ts src/Components/Layout/MainLayout.tsx src/App.tsx
npm run build
```

The 14 unit tests cover URL parsing, Unicode/reserved characters, filter/sort mapping, pagination boundaries, authenticated requests, response normalization, invalid responses, HTTP/network errors, and cancellation. They use mocked responses, not a real database.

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

## Local verification boundary

The frontend build, 14 search unit tests, and targeted search/layout lint passed. The 17 existing backend `GetWorldsEndpointTest` cases also passed (mocked database/SQL-construction tests).

Browser flows were exercised against an isolated local sample-data API, including filters, pagination, sorting, reload/back, error retry, missing/expired sessions, guest entry, request cancellation, responsive layout, and keyboard navigation. The sample API is outside the Git worktree and is not shipped. These checks do **not** replace item 11 or full integration against the team's real database and permissions.
