# Microsoft Graph & Exchange Online Pitfalls (Outlook.com)

Reference notes for subtle behaviors encountered when automating personal Outlook.com mailboxes through Microsoft Graph v1.0.

## 1. OAuth Tenant Endpoint

- Apps registered with **Personal accounts only** MUST authenticate against:
  `https://login.microsoftonline.com/consumers/oauth2/v2.0`
- Using `/common/` fails for personal-only app registrations.
- Store `client_id` and `token.json` outside the repo (`~/.config/outlook-graph/`). Request `offline_access` so refresh tokens can renew silently without repeating device login.

## 2. Inbox `messageRules` Multiple Conditions Are AND, Not OR

- If a single rule sets both `senderContains` and `bodyOrSubjectContains`, Exchange evaluates them with logical **AND**.
- Always create **single-predicate rules** (e.g., separate `(Senders)` and `(Keywords)` rules) with `"stopProcessingRules": true` and explicit `sequence` ordering.
- Put urgent/protection rules (e.g., `assignCategories` with no `moveToFolder`) at the top (`sequence: 1`) so important alerts remain in `Inbox`.
- Note: `PATCH` on `messageRules` works for renaming or updating `conditions`/`actions` while preserving `sequence` and `isEnabled`.

## 3. Moving Messages Changes the Message `id`

- `POST /me/messages/{id}/move` returns the moved message with a **new `id`**.
- Always capture `response.body.id` as `new_id` in any rollback manifest so undo operations can locate moved items.
- Mark unread messages as read (`PATCH /me/messages/{id}`) **before** moving them so you do not lose track of the pre-move ID.

## 4. Permanently Deleting Contacts & Folders from `Deleted Items`

- Standard `DELETE` on contacts or contact folders already inside `Deleted Items` returns HTTP `204`, but Exchange soft-deletes them back into `Deleted Items` (no-op).
- To permanently remove them, use `POST .../permanentDelete` with an **empty body** and **no `Content-Type` header**:
  - `POST /me/contactFolders/{folderId}/contacts/{contactId}/permanentDelete`
  - `POST /me/contactFolders/{deletedItemsId}/childFolders/{childFolderId}/permanentDelete`
- Always verify with a single item first and check that `totalItemCount` actually decrements before batching.

## 5. Hiding Built-in / Leftover Empty Folders

- Built-in folders such as `RSS Feeds` / `RSS 源` or `Conversation History` cannot always be deleted, but can be hidden from the sidebar via MAPI `PR_ATTR_HIDDEN` (`Boolean 0x10F4`):
  ```json
  {
    "singleValueExtendedProperties": [
      { "id": "Boolean 0x10F4", "value": "true" }
    ]
  }
  ```
- Send via `PATCH /me/mailFolders/{folderId}` and verify `isHidden` becomes `true`. Set `"value": "false"` to unhide.
- When URL-encoding OData `$expand` queries containing spaces/quotes, always percent-encode query values so Python `http.client` does not raise `InvalidURL`.

## 6. Batching & Throttling (`/$batch`)

- Microsoft Graph `/$batch` accepts at most **20 subrequests per request**.
- Send batch chunks **sequentially** for the same mailbox to minimize throttling and mailbox lock contention.
- On HTTP `429`, `503`, or `504` (either outer response or individual batch subresponse), retry only the affected requests after honoring `Retry-After` (with exponential backoff fallback).

## 7. Folder `totalItemCount` Cache & Windows Encoding

- `Deleted Items` `totalItemCount` can temporarily lag by 1 or more after bulk moves; verify conservation by paginating actual messages when needed.
- On Windows PowerShell 5.1, stdout defaults to legacy encodings; always reconfigure `sys.stdout.reconfigure(encoding="utf-8")` and open JSON files with `encoding="utf-8"`.
