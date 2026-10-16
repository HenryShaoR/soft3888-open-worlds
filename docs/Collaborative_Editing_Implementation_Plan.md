# Linear collaborative editing: backend design and implementation

This document supersedes the original proposal with the final rules agreed in the discussion. The backend implementation stays on the current branch and retains the existing sparse version/blob storage.

## 1. Version rules

A release is a commit in a linear history. Appending amends the current commit and immediately changes the content readers see. Only the latest release can be amended. Historical releases remain unchanged.

| Actor | Pending version | Allowed content actions |
| --- | --- | --- |
| Owner | None | Amend current release; create a named release; revert a historical release into a new release |
| Owner | Exists | Append to pending; approve the entire pending version; discard it |
| Collaborator | None | First successful edit creates pending and saves into it |
| Collaborator | Exists | Append to the existing pending version |
| Viewer/public | Either | Read accessible approved versions only |

Only the owner may approve, discard, or revert. Revert requires no pending version and produces a new released snapshot; it does not delete intervening history. An owner must resolve pending before creating a separate release or reverting. A request to create a separate release while pending exists returns `409 PENDING_EXISTS`.

Approval renames the existing pending version and sets `is_approved = TRUE`; its ID is preserved. Discard deletes the pending version, its versioned data, and identities that have no remaining blobs. An entity created and removed entirely in pending never becomes public. The owner may remove an unwanted entity from pending and publish the remaining changes; approval itself always covers the whole draft.

There is no branching, merging, or independent advancement of main while pending exists. Consequently there is **no `base_version_id` column or rebase flow**. The latest approved release is always the pending version's base.

## 2. Minimal schema changes

Keep `versions.is_approved` and its unique partial index allowing one pending version per world. Add:

- `versions.revision`: changes whenever a successful content mutation changes a version's representation, and on approval. This distinguishes amendments that retain the same version ID. Even a redundant accepted save may advance the revision; publication checks the effective diff.
- `versions.approved_by` and `approved_at`: approval attribution independent of the last content editor.
- `entity_image_sets(entity_id, version)`: marks a replacement attachment set, including an explicitly empty set. Attachments at that marker replace inherited attachments instead of accumulating every older image row.

Discard also advances the surviving release's revision to invalidate browser tokens from before pending was created. This does not change its content or last editor.

Sparse blob reads continue to use `version <= selected_version`. This is valid because all writers enforce a single pending tip and never amend historical releases. Migration rejects existing data where a pending version has later versions in the same world.

## 3. Central version service

`backend/services/versions.py` supplies the shared resolver, world lock, mutation transaction, revision token, and errors. Content routes no longer select targets through test-specific cursor branches.

The mutation transaction:

1. Locks the world row with `FOR UPDATE`.
2. Rechecks the current role after acquiring the lock.
3. Validates the request's version/revision token against the current tip.
4. Selects the write target using the actor/pending table above.
5. Applies all resource changes and increments the revision.
6. Explicitly commits success. Early error returns roll back, including a newly created pending row.

Every world/entity/relation mutation, approval, discard, and revert follows this protocol. Membership mutations take the same world lock so saves and role changes have a defined ordering.

A world-wide revision deliberately makes independent edits conflict when they were based on the same revision. This is a small, predictable implementation; it does not silently merge or overwrite another browser's stale input.

## 4. Read and visibility rules

| Selector | Result |
| --- | --- |
| No selector | Latest approved release |
| `version=pending` | Existing pending version, owner/collaborator only; 404 if absent |
| Numeric ID or release name | Exact matching version in this world, with draft permission checks |
| `for_edit=true` on world/entity editing reads | Pending if present, otherwise the current release; editors only |

GET requests never create pending versions. Missing/future/foreign-world IDs do not fall back to an earlier version. No approved version means no public snapshot.

World, entity, relation, and history reads enforce draft visibility. Entity/history relationships are scoped to the requested world. Relation detail requires active endpoints at the selected version. Public access policy uses the released world's privacy snapshot; pending privacy changes do not affect live access. Privacy changes are owner-only.

Entity and diff reads use a consistent PostgreSQL snapshot so response content and revision tokens refer to the same state. World details obtain content and revision in the same query, with draft authorization checked in that query.

Versioned world/entity bodies are read fresh rather than served from old Redis document keys. World-scoped HTTP reads use `Cache-Control: no-store`, ensuring current access and amendments are checked. Existing invalidation remains for related cached surfaces. Previously issued signed asset URLs retain their existing expiry behavior.

## 5. API concurrency contract

World detail returns `world.version_context`. Entity/relation detail, their mutation responses, and the diff return `version_context` at the top level. World mutation returns it inside `world`; approve/discard/revert return it at the top level.

```json
{
  "version": 42,
  "revision": 7,
  "is_approved": false,
  "write_token": "\"12:42:7\""
}
```

Send the exact token with the mutation:

```http
If-Match: "12:42:7"
```

The token includes world ID, version ID, and revision. It is a concurrency precondition, not an authorization credential. It is separate from the body-cache ETag generated by middleware.

Required for:

- World PATCH, including amendment and named release creation.
- Entity and relation creation, edits, and deletion.
- Approval, discard, and revert.

Initial world creation, discussion, membership operations, and image upload do not require a content token. Creation/editing of an entity with its image and relation payload is one transaction.

| Status/code | Meaning and client response |
| --- | --- |
| `428 VERSION_REQUIRED` | Load the intended snapshot and send its token |
| `409 VERSION_CHANGED` | Preserve unsaved input; reload/compare before retrying |
| `409 PENDING_EXISTS` | Owner must approve/discard pending before release creation/revert |
| `409 EMPTY_DRAFT` | No effective changes to publish; edit or discard |
| `409 NAME_EXISTS` | Choose a different release name |
| `409 ENTITY_NAME_EXISTS` | Active entity name already exists in the effective edit snapshot |
| `409 INVALID_GRAPH` | Repair a relation referencing an inactive entity |
| `403 OWNER_REQUIRED` | Operation is owner-only |
| `403 DRAFT_FORBIDDEN` | Requester cannot read pending |
| `404 VERSION_NOT_FOUND` | No exact accessible snapshot for that selector |

A pending token becomes stale on approval even though its version ID stays the same. A delayed collaborator save must not amend that newly released version or automatically create another draft.

Retries with stale tokens fail safely; there is no idempotency-response store in this implementation. After an ambiguous timeout, fetch current state before attempting another mutation. Never automatically fetch a new token and replay a stale form without review.

## 6. Review and snapshot corrections

- The diff includes world cover hashes, entity image sets, entity glyphs/types, relation types/direction/color, and additions/deletions.
- Entity/relation type aliases now match the comparison keys; changing a type no longer raises an alias lookup error.
- The diff carries the reviewed version token; approval requires that exact revision.
- Approval rejects an empty effective diff and active relations whose endpoints are inactive.
- Entity deletion tombstones all incident relations in the effective pending graph, including draft-only edges.
- Image removal and empty image lists override older sets. Revert restores historical image sets along with world/entity/relation content.
- Public comment provenance records an approved version rather than a hidden pending version.
- Discard preserves image objects that may be shared elsewhere. Unreferenced upload garbage collection is outside this change; blindly deleting image hashes during discard is unsafe.

## 7. Edge cases and expected results

| Scenario | Result |
| --- | --- |
| Two first collaborator edits | One creates pending; the other gets a stale-token conflict |
| Two amendments from one revision | One succeeds; the other conflicts |
| Edit wins a race with approval | Approval fails because the reviewed revision changed |
| Approval wins a race with edit | The old pending token fails; the release stays as reviewed |
| Approval races with discard | Exactly one transition succeeds |
| Owner release creation races with first collaborator edit | One wins; the other conflicts; no parallel histories |
| Revert races with first collaborator edit | World lock and token decide ordering; pending cannot be bypassed |
| Membership revoked before save acquires lock | Save is denied |
| Draft-only entity discarded | Version blobs and unused entity/relation identities are removed |
| Create then delete the same draft-only entity | No net entity change in diff; empty overall draft cannot publish |
| Draft-only relation followed by entity deletion | Both disappear from the effective graph |
| Owner rejects one entity | Owner removes it and its incident edges from pending, or discards the whole draft |
| Viewer guesses pending ID/name | Denied just like the `pending` alias |
| Owner appends while pending exists | Pending changes only; released content stays the same |
| Invalid relation payload after pending creation | Entire mutation rolls back; no empty pending row is committed |
| Public world becomes private in pending | Public access remains unchanged until approval |
| No released privacy snapshot | World is not implicitly made public |

## 8. Migration and deployment

Existing installations apply `005_pending_versions.sql` first if necessary, then `006_linear_version_history.sql`. Fresh databases use the updated `schema.sql`. Stop application writers during migration and deploy the updated backend together with a compatible client.

Migration adds revision/approval metadata and image-set markers. It preserves the old observable accumulated image sets during backfill. Historical removal intent cannot be reconstructed if the old representation lost it. Backfill runs only when the marker table is absent, so rerunning the migration cannot resurrect subsequently removed images.

Migration rejects nonlinear legacy pending history rather than silently rewriting stored user content. Resolve such data before retrying. No production database migration is performed by the code change itself.

The frontend now carries `version_context.write_token` through world/entity edits, deletion, approval, discard, and revert. Editors load `for_edit=true`; entity forms pin details, relationship choices, and pagination to that snapshot and verify its revision before hydrating. Opening an editor does not create a draft. Owner release/amend controls are hidden while pending exists; collaborators only save to pending.

Conflicts preserve local form inputs and stop submission until the user reloads. Review actions use the displayed diff token; a stale review requires an explicit reload and a new decision. Revert checks the current release when its dialog opens and remains unavailable to non-owners or while pending exists. World-scoped reads bypass persisted and browser caches, including entries stored by older clients.

Creating a release from the entity editor still uses two backend transactions: create the release, then save the entity using the returned token. The editor records the first commit immediately and reports partial success if the entity fails. A retry after a validation error uses that committed release without creating another checkpoint. Network errors or malformed success responses require checking the latest state before resubmission. Making these two operations atomic would require a separate backend API change.

## 9. Verification

`backend/tests/test_linear_versions_integration.py` runs real endpoint SQL and independent PostgreSQL transactions in a unique temporary schema. Use `OPENWORLD_TEST_DATABASE_URL` (the existing backend test runner's variable), or `OPENWORLD_TEST_DSN`, pointing at a dedicated test database. External storage, mail, and cache calls are stubbed.

Coverage includes the role/action matrix, exact draft selectors, stale saves/reviews, owner-only revert, rollback of failed mutations, image removal/revert, entity/relation deletion, empty diffs, type changes, migration backfill/rerun, and first-save/publication/discard races.

Existing endpoint unit tests isolate the version-service boundary and continue testing payload validation and content SQL. Authorization, state transitions, and concurrency are tested against PostgreSQL rather than alternate production `FakeCursor` branches.


Frontend regression tests (`node --test frontend/tests/*.test.mjs`) cover mutation preconditions, stale reviews, first collaborator saves, exact snapshot loading, pagination races, discarded entities, permission revocation, partial release/entry saves, and old cache entries. `npm run build` and `npm run lint` run from `frontend/`. These automated client tests use mocked HTTP responses; they do not replace browser acceptance with the migrated database.
