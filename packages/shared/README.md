# @hostelhub/shared

Code used by both the web app (`frontend/`) and the mobile app (`mobile/`). It has no runtime
dependencies: each app passes in its HTTP client and date library.

* `src/api/` endpoints, session handling, error messages
* `src/format.js`, `src/status.js`, `src/validation.js`, `src/permissions.js`
* `types/api.d.ts` generated; with the backend running:
  `npx openapi-typescript@7 http://localhost:8080/v3/api-docs -o packages/shared/types/api.d.ts`

Tests: `node --test` from this folder.

Relative imports inside `src/` need the `.js` extension, so that Node can run the tests.
