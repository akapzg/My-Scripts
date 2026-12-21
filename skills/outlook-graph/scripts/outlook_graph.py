#!/usr/bin/env python3
"""Stdlib-only Microsoft Graph CLI for personal Outlook.com mailboxes.

Config directory:
  OUTLOOK_GRAPH_CONFIG_DIR env var, or ~/.config/outlook-graph/
Files in config directory:
  config.json       {"client_id": "<APP_CLIENT_ID>", "tenant": "consumers"}
  device_auth.json  temporary device-code flow state
  token.json        cached OAuth tokens (never printed)
"""

from __future__ import annotations

import argparse
import json
import os
import stat
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

GRAPH_BASE = "https://graph.microsoft.com/v1.0"
DEFAULT_SCOPES = (
    "offline_access User.Read Mail.ReadWrite "
    "MailboxSettings.ReadWrite Contacts.ReadWrite Calendars.ReadWrite"
)
DEFAULT_TENANT = "consumers"


def get_config_dir() -> Path:
    env_dir = os.environ.get("OUTLOOK_GRAPH_CONFIG_DIR")
    return Path(env_dir).expanduser() if env_dir else (Path.home() / ".config" / "outlook-graph")


def _paths() -> dict[str, Path]:
    base = get_config_dir()
    return {
        "base": base,
        "config": base / "config.json",
        "device_auth": base / "device_auth.json",
        "token": base / "token.json",
    }


def _chmod_private(path: Path) -> None:
    if os.name != "nt":
        try:
            os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)
        except OSError:
            pass


def _save_json(path: Path, data: Any, private: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    if private:
        _chmod_private(path)


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _load_config() -> tuple[str, str]:
    cfg_path = _paths()["config"]
    if not cfg_path.exists():
        raise RuntimeError(
            f"Config file not found: {cfg_path}. Create it with "
            '{"client_id": "<YOUR_CLIENT_ID>", "tenant": "consumers"}.'
        )
    cfg = _load_json(cfg_path)
    client_id = str(cfg.get("client_id") or "").strip()
    if not client_id or client_id.startswith("<"):
        raise RuntimeError(f"Invalid or placeholder client_id in {cfg_path}.")
    tenant = str(cfg.get("tenant") or DEFAULT_TENANT).strip()
    return client_id, tenant


def _auth_base(tenant: str) -> str:
    return f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0"


def _http_post_form(url: str, form_data: dict[str, str]) -> dict[str, Any]:
    encoded = urllib.parse.urlencode(form_data).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=encoded,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _http_request(
    method: str,
    url: str,
    access_token: str,
    body: Any = None,
    empty_post: bool = False,
    max_retries: int = 5,
) -> dict[str, Any] | list[Any] | None:
    headers: dict[str, str] = {"Authorization": f"Bearer {access_token}"}
    data: bytes | None = None
    if empty_post:
        data = b""
    elif body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")

    for attempt in range(max_retries):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw.strip() else None
        except urllib.error.HTTPError as err:
            if err.code in (429, 503, 504) and attempt < max_retries - 1:
                ra = err.headers.get("Retry-After")
                wait_s = int(ra) if (ra and ra.isdigit()) else (2 ** attempt) * 2
                time.sleep(min(wait_s, 60))
                continue
            raise
    return None


def _paginate(url: str, access_token: str, limit: int = 0) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    next_url: str | None = url
    while next_url:
        res = _http_request("GET", next_url, access_token)
        data = res if isinstance(res, dict) else {}
        items.extend(data.get("value") or [])
        if limit > 0 and len(items) >= limit:
            return items[:limit]
        next_url = data.get("@odata.nextLink")
    return items


def _graph_batch(
    requests_list: list[dict[str, Any]],
    access_token: str,
    chunk_size: int = 20,
    max_retries: int = 5,
) -> list[dict[str, Any]]:
    all_responses: list[dict[str, Any]] = []
    batch_url = f"{GRAPH_BASE}/$batch"
    for i in range(0, len(requests_list), chunk_size):
        pending = list(requests_list[i : i + chunk_size])
        for attempt in range(max_retries):
            res = _http_request("POST", batch_url, access_token, body={"requests": pending})
            responses = (res or {}).get("responses", []) if isinstance(res, dict) else []
            retry_ids: set[str] = set()
            max_wait = 0
            for r in responses:
                status = int(r.get("status", 0))
                if status in (429, 503, 504) and attempt < max_retries - 1:
                    retry_ids.add(str(r["id"]))
                    hdrs = r.get("headers") or {}
                    ra = hdrs.get("Retry-After") or hdrs.get("retry-after")
                    wait_s = int(ra) if (ra and str(ra).isdigit()) else (2 ** attempt) * 2
                    max_wait = max(max_wait, min(wait_s, 60))
                else:
                    all_responses.append(r)
            if not retry_ids:
                break
            pending = [req for req in pending if str(req["id"]) in retry_ids]
            time.sleep(max_wait or 2)
    return all_responses


def _refresh_tokens(token_data: dict[str, Any]) -> dict[str, Any]:
    client_id, cfg_tenant = _load_config()
    tenant = str(token_data.get("tenant") or cfg_tenant)
    refresh_tok = token_data.get("refresh_token")
    if not refresh_tok:
        raise RuntimeError("No refresh_token in token.json. Re-run auth-start / auth-complete.")
    form: dict[str, str] = {
        "grant_type": "refresh_token",
        "client_id": str(token_data.get("client_id") or client_id),
        "refresh_token": str(refresh_tok),
    }
    if token_data.get("scope"):
        form["scope"] = str(token_data["scope"])
    new_data = _http_post_form(f"{_auth_base(tenant)}/token", form)
    saved = dict(new_data)
    saved["obtained_at"] = time.time()
    saved["client_id"] = form["client_id"]
    saved["tenant"] = tenant
    if "refresh_token" not in saved:
        saved["refresh_token"] = refresh_tok
    _save_json(_paths()["token"], saved, private=True)
    return saved


def _get_access_token() -> str:
    tok_path = _paths()["token"]
    if not tok_path.exists():
        raise RuntimeError(f"Token file not found: {tok_path}. Run auth-start and auth-complete first.")
    token_data = _load_json(tok_path)
    obtained_at = float(token_data.get("obtained_at", 0))
    expires_in = float(token_data.get("expires_in", 0))
    if time.time() >= obtained_at + expires_in - 120:
        token_data = _refresh_tokens(token_data)
    return str(token_data["access_token"])


def _load_ids(args: argparse.Namespace) -> list[str]:
    ids: list[str] = list(args.id or [])
    if args.ids_file:
        raw = _load_json(Path(args.ids_file))
        if isinstance(raw, list):
            for item in raw:
                if isinstance(item, str):
                    ids.append(item)
                elif isinstance(item, dict) and item.get("id"):
                    ids.append(str(item["id"]))
        else:
            raise ValueError("--ids-file must contain a JSON array of IDs or objects with 'id'.")
    if not ids:
        raise ValueError("Provide at least one --id or --ids-file.")
    return ids


def _print_json(data: Any) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def _resolve_folder_id(dest: str, access_token: str) -> str:
    folders = _paginate(f"{GRAPH_BASE}/me/mailFolders?$top=100&includeHiddenFolders=true", access_token)
    for f in folders:
        if f.get("id") == dest or (f.get("displayName") or "").lower() == dest.lower():
            return str(f["id"])
    return dest


# ── Auth & Check ──────────────────────────────────────────────────────────────

def cmd_check(_args: argparse.Namespace) -> int:
    paths = _paths()
    result: dict[str, Any] = {
        "config_dir": str(paths["base"]),
        "config_exists": paths["config"].exists(),
        "token_exists": paths["token"].exists(),
    }
    if paths["config"].exists():
        try:
            _client_id, tenant = _load_config()
            result["config_valid"] = True
            result["tenant"] = tenant
        except Exception as err:
            result["config_valid"] = False
            result["config_error"] = str(err)
    if paths["token"].exists():
        tok = _load_json(paths["token"])
        expires_at = float(tok.get("obtained_at", 0)) + float(tok.get("expires_in", 0))
        result["has_refresh_token"] = bool(tok.get("refresh_token"))
        result["seconds_until_expiry"] = int(expires_at - time.time())
        result["scope"] = tok.get("scope")
    _print_json(result)
    return 0 if result.get("config_valid") else 1


def cmd_auth_start(args: argparse.Namespace) -> int:
    client_id, tenant = _load_config()
    data = _http_post_form(
        f"{_auth_base(tenant)}/devicecode",
        {"client_id": client_id, "scope": args.scope},
    )
    saved = dict(data)
    saved["scope"] = args.scope
    saved["client_id"] = client_id
    saved["tenant"] = tenant
    saved["created_at"] = time.time()
    _save_json(_paths()["device_auth"], saved, private=True)
    _print_json(
        {
            "verification_uri": data.get("verification_uri"),
            "user_code": data.get("user_code"),
            "expires_in": data.get("expires_in"),
            "message": data.get("message"),
        }
    )
    return 0


def cmd_auth_complete(args: argparse.Namespace) -> int:
    da_path = _paths()["device_auth"]
    if not da_path.exists():
        raise RuntimeError("device_auth.json not found. Run auth-start first.")
    da = _load_json(da_path)
    client_id = str(da.get("client_id") or _load_config()[0])
    tenant = str(da.get("tenant") or _load_config()[1])
    interval = int(da.get("interval", 5))
    deadline = time.time() + args.timeout
    token_url = f"{_auth_base(tenant)}/token"

    while True:
        try:
            data = _http_post_form(
                token_url,
                {
                    "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
                    "client_id": client_id,
                    "device_code": str(da["device_code"]),
                },
            )
            saved = dict(data)
            saved["obtained_at"] = time.time()
            saved["client_id"] = client_id
            saved["tenant"] = tenant
            _save_json(_paths()["token"], saved, private=True)
            _print_json(
                {
                    "status": "ok",
                    "scope": data.get("scope"),
                    "expires_in": data.get("expires_in"),
                }
            )
            return 0
        except urllib.error.HTTPError as err:
            body = err.read().decode("utf-8", errors="replace")
            try:
                err_json = json.loads(body)
            except json.JSONDecodeError:
                print(f"HTTP {err.code}: {body}", file=sys.stderr)
                return 1
            code = err_json.get("error")
            if code == "authorization_pending":
                if time.time() + interval > deadline:
                    _print_json({"status": "pending", "error": code})
                    return 2
                time.sleep(interval)
                continue
            if code == "slow_down":
                interval += 5
                if time.time() + interval > deadline:
                    _print_json({"status": "pending", "error": code})
                    return 2
                time.sleep(interval)
                continue
            print(f"HTTP {err.code}: {body}", file=sys.stderr)
            return 1


# ── Folders ───────────────────────────────────────────────────────────────────

def cmd_folders_list(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    params = {"$top": "100"}
    if args.include_hidden:
        params["includeHiddenFolders"] = "true"
    folders = _paginate(f"{GRAPH_BASE}/me/mailFolders?{urllib.parse.urlencode(params)}", tok)
    out = [
        {
            "id": f.get("id"),
            "displayName": f.get("displayName"),
            "totalItemCount": f.get("totalItemCount", 0),
            "unreadItemCount": f.get("unreadItemCount", 0),
            "childFolderCount": f.get("childFolderCount", 0),
            "isHidden": f.get("isHidden", False),
        }
        for f in folders
    ]
    _print_json(out)
    return 0


def cmd_folders_create(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    res = _http_request("POST", f"{GRAPH_BASE}/me/mailFolders", tok, body={"displayName": args.name})
    _print_json(res)
    return 0


def cmd_folders_rename(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    fid = urllib.parse.quote(args.id, safe="")
    res = _http_request("PATCH", f"{GRAPH_BASE}/me/mailFolders/{fid}", tok, body={"displayName": args.new_name})
    _print_json(res)
    return 0


def _set_folder_hidden(folder_id: str, hidden: bool) -> int:
    tok = _get_access_token()
    fid = urllib.parse.quote(folder_id, safe="")
    res = _http_request(
        "PATCH",
        f"{GRAPH_BASE}/me/mailFolders/{fid}",
        tok,
        body={"singleValueExtendedProperties": [{"id": "Boolean 0x10F4", "value": "true" if hidden else "false"}]},
    )
    _print_json({"id": folder_id, "isHidden": (res or {}).get("isHidden") if isinstance(res, dict) else hidden})
    return 0


def cmd_folders_delete(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    fid = urllib.parse.quote(args.id, safe="")
    meta = _http_request("GET", f"{GRAPH_BASE}/me/mailFolders/{fid}", tok)
    total = int((meta or {}).get("totalItemCount", -1)) if isinstance(meta, dict) else -1
    if total > 0 and not args.force:
        raise RuntimeError(f"Folder is not empty ({total} items). Pass --force to delete anyway.")
    _http_request("DELETE", f"{GRAPH_BASE}/me/mailFolders/{fid}", tok)
    _print_json({"status": "deleted", "id": args.id})
    return 0


# ── Messages ──────────────────────────────────────────────────────────────────

def cmd_messages_list(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    fid = urllib.parse.quote(_resolve_folder_id(args.folder, tok), safe="")
    params: dict[str, Any] = {
        "$top": min(max(args.limit, 1), 100) if args.limit > 0 else 100,
        "$select": "id,subject,from,receivedDateTime,isRead,hasAttachments,flag,categories,parentFolderId",
        "$orderby": "receivedDateTime desc",
    }
    if args.unread_only:
        params["$filter"] = "isRead eq false"
    msgs = _paginate(f"{GRAPH_BASE}/me/mailFolders/{fid}/messages?{urllib.parse.urlencode(params)}", tok, limit=args.limit)
    _print_json(msgs)
    return 0


def cmd_messages_move(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    ids = _load_ids(args)
    dest_id = _resolve_folder_id(args.dest, tok)

    if args.mark_read:
        mark_reqs = [
            {
                "id": str(i),
                "method": "PATCH",
                "url": f"/me/messages/{urllib.parse.quote(mid, safe='')}",
                "headers": {"Content-Type": "application/json"},
                "body": {"isRead": True},
            }
            for i, mid in enumerate(ids)
        ]
        _graph_batch(mark_reqs, tok)

    move_reqs = [
        {
            "id": str(i),
            "method": "POST",
            "url": f"/me/messages/{urllib.parse.quote(mid, safe='')}/move",
            "headers": {"Content-Type": "application/json"},
            "body": {"destinationId": dest_id},
        }
        for i, mid in enumerate(ids)
    ]
    resps = _graph_batch(move_reqs, tok)
    manifest: list[dict[str, Any]] = []
    failures: list[dict[str, Any]] = []
    for r in resps:
        idx = int(r["id"])
        st = int(r.get("status", 0))
        body = r.get("body") or {}
        if 200 <= st < 300:
            manifest.append({"old_id": ids[idx], "new_id": body.get("id"), "dest_folder_id": dest_id})
        else:
            failures.append({"old_id": ids[idx], "status": st, "error": body})

    if args.manifest:
        _save_json(Path(args.manifest), manifest)

    _print_json({"moved": len(manifest), "failed": len(failures), "failures": failures[:10]})
    return 0 if not failures else 1


def cmd_messages_delete(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    ids = _load_ids(args)
    reqs: list[dict[str, Any]] = []
    for i, mid in enumerate(ids):
        q_id = urllib.parse.quote(mid, safe="")
        if args.permanent:
            reqs.append({"id": str(i), "method": "POST", "url": f"/me/messages/{q_id}/permanentDelete"})
        else:
            reqs.append({"id": str(i), "method": "DELETE", "url": f"/me/messages/{q_id}"})
    resps = _graph_batch(reqs, tok)
    ok = sum(1 for r in resps if 200 <= int(r.get("status", 0)) < 300)
    fails = [r for r in resps if not (200 <= int(r.get("status", 0)) < 300)]
    _print_json({"deleted": ok, "failed": len(fails), "permanent": bool(args.permanent), "failures": fails[:10]})
    return 0 if not fails else 1


# ── Rules & Categories ────────────────────────────────────────────────────────

def cmd_rules_list(_args: argparse.Namespace) -> int:
    tok = _get_access_token()
    rules = _paginate(f"{GRAPH_BASE}/me/mailFolders/inbox/messageRules?$top=100", tok)
    rules.sort(key=lambda r: r.get("sequence", 999))
    _print_json(rules)
    return 0


def cmd_rules_backup(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    rules = _paginate(f"{GRAPH_BASE}/me/mailFolders/inbox/messageRules?$top=100", tok)
    out = Path(args.path)
    _save_json(out, rules)
    _print_json({"status": "ok", "count": len(rules), "saved_to": str(out)})
    return 0


def cmd_rules_create(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    payload = _load_json(Path(args.json_file))
    res = _http_request("POST", f"{GRAPH_BASE}/me/mailFolders/inbox/messageRules", tok, body=payload)
    _print_json(res)
    return 0


def cmd_rules_delete(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    rid = urllib.parse.quote(args.id, safe="")
    _http_request("DELETE", f"{GRAPH_BASE}/me/mailFolders/inbox/messageRules/{rid}", tok)
    _print_json({"status": "deleted", "id": args.id})
    return 0


def cmd_categories_list(_args: argparse.Namespace) -> int:
    tok = _get_access_token()
    cats = _paginate(f"{GRAPH_BASE}/me/outlook/masterCategories?$top=100", tok)
    _print_json(cats)
    return 0


def cmd_categories_create(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    res = _http_request(
        "POST",
        f"{GRAPH_BASE}/me/outlook/masterCategories",
        tok,
        body={"displayName": args.name, "color": args.color},
    )
    _print_json(res)
    return 0


# ── Contacts ──────────────────────────────────────────────────────────────────

def cmd_contacts_folders(_args: argparse.Namespace) -> int:
    tok = _get_access_token()
    _print_json(_paginate(f"{GRAPH_BASE}/me/contactFolders?$top=100", tok))
    return 0


def cmd_contacts_list(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    if args.folder_id:
        fid = urllib.parse.quote(args.folder_id, safe="")
        url = f"{GRAPH_BASE}/me/contactFolders/{fid}/contacts?$top=250"
    else:
        url = f"{GRAPH_BASE}/me/contacts?$top=250"
    _print_json(_paginate(url, tok))
    return 0


def cmd_contacts_delete(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    ids = _load_ids(args)
    prefix = f"/me/contactFolders/{urllib.parse.quote(args.folder_id, safe='')}/contacts" if args.folder_id else "/me/contacts"
    reqs: list[dict[str, Any]] = []
    for i, cid in enumerate(ids):
        q_cid = urllib.parse.quote(cid, safe="")
        if args.permanent:
            reqs.append({"id": str(i), "method": "POST", "url": f"{prefix}/{q_cid}/permanentDelete"})
        else:
            reqs.append({"id": str(i), "method": "DELETE", "url": f"{prefix}/{q_cid}"})
    resps = _graph_batch(reqs, tok)
    ok = sum(1 for r in resps if 200 <= int(r.get("status", 0)) < 300)
    fails = [r for r in resps if not (200 <= int(r.get("status", 0)) < 300)]
    _print_json({"deleted": ok, "failed": len(fails), "permanent": bool(args.permanent), "failures": fails[:10]})
    return 0 if not fails else 1


# ── Calendars ─────────────────────────────────────────────────────────────────

def cmd_calendars_list(_args: argparse.Namespace) -> int:
    tok = _get_access_token()
    _print_json(_paginate(f"{GRAPH_BASE}/me/calendars?$top=100", tok))
    return 0


def cmd_calendars_events(args: argparse.Namespace) -> int:
    tok = _get_access_token()
    params = urllib.parse.urlencode(
        {
            "$top": min(max(args.limit, 1), 250) if args.limit > 0 else 100,
            "$select": "id,subject,start,end,isAllDay,type,recurrence,organizer,categories,showAs,isCancelled,location",
        }
    )
    if args.calendar_id:
        cid = urllib.parse.quote(args.calendar_id, safe="")
        url = f"{GRAPH_BASE}/me/calendars/{cid}/events?{params}"
    else:
        url = f"{GRAPH_BASE}/me/events?{params}"
    _print_json(_paginate(url, tok, limit=args.limit))
    return 0


# ── CLI Wiring ────────────────────────────────────────────────────────────────

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Outlook Microsoft Graph CLI (personal accounts)")
    sub = p.add_subparsers(dest="command", required=True)

    s_check = sub.add_parser("check", help="Check local config and token status (no secrets printed)")
    s_check.set_defaults(func=cmd_check)

    s_as = sub.add_parser("auth-start", help="Start device-code OAuth flow")
    s_as.add_argument("--scope", default=DEFAULT_SCOPES)
    s_as.set_defaults(func=cmd_auth_start)

    s_ac = sub.add_parser("auth-complete", help="Poll device-code OAuth flow until complete")
    s_ac.add_argument("--timeout", type=int, default=30)
    s_ac.set_defaults(func=cmd_auth_complete)

    # folders
    s_f = sub.add_parser("folders", help="Manage mail folders")
    sf = s_f.add_subparsers(dest="subcmd", required=True)
    sf_l = sf.add_parser("list")
    sf_l.add_argument("--include-hidden", action="store_true")
    sf_l.set_defaults(func=cmd_folders_list)
    sf_c = sf.add_parser("create")
    sf_c.add_argument("name")
    sf_c.set_defaults(func=cmd_folders_create)
    sf_r = sf.add_parser("rename")
    sf_r.add_argument("id")
    sf_r.add_argument("new_name")
    sf_r.set_defaults(func=cmd_folders_rename)
    sf_h = sf.add_parser("hide")
    sf_h.add_argument("id")
    sf_h.set_defaults(func=lambda a: _set_folder_hidden(a.id, True))
    sf_u = sf.add_parser("unhide")
    sf_u.add_argument("id")
    sf_u.set_defaults(func=lambda a: _set_folder_hidden(a.id, False))
    sf_d = sf.add_parser("delete")
    sf_d.add_argument("id")
    sf_d.add_argument("--force", action="store_true")
    sf_d.set_defaults(func=cmd_folders_delete)

    # messages
    s_m = sub.add_parser("messages", help="Manage messages")
    sm = s_m.add_subparsers(dest="subcmd", required=True)
    sm_l = sm.add_parser("list")
    sm_l.add_argument("--folder", default="inbox")
    sm_l.add_argument("--limit", type=int, default=100)
    sm_l.add_argument("--unread-only", action="store_true")
    sm_l.set_defaults(func=cmd_messages_list)
    sm_mv = sm.add_parser("move")
    sm_mv.add_argument("--dest", required=True)
    sm_mv.add_argument("--id", nargs="*")
    sm_mv.add_argument("--ids-file")
    sm_mv.add_argument("--mark-read", action="store_true")
    sm_mv.add_argument("--manifest")
    sm_mv.set_defaults(func=cmd_messages_move)
    sm_d = sm.add_parser("delete")
    sm_d.add_argument("--id", nargs="*")
    sm_d.add_argument("--ids-file")
    sm_d.add_argument("--permanent", action="store_true")
    sm_d.set_defaults(func=cmd_messages_delete)

    # rules
    s_r = sub.add_parser("rules", help="Manage inbox rules")
    sr = s_r.add_subparsers(dest="subcmd", required=True)
    sr.add_parser("list").set_defaults(func=cmd_rules_list)
    sr_b = sr.add_parser("backup")
    sr_b.add_argument("path")
    sr_b.set_defaults(func=cmd_rules_backup)
    sr_c = sr.add_parser("create")
    sr_c.add_argument("--json-file", required=True)
    sr_c.set_defaults(func=cmd_rules_create)
    sr_d = sr.add_parser("delete")
    sr_d.add_argument("id")
    sr_d.set_defaults(func=cmd_rules_delete)

    # categories
    s_cat = sub.add_parser("categories", help="Manage master categories")
    scat = s_cat.add_subparsers(dest="subcmd", required=True)
    scat.add_parser("list").set_defaults(func=cmd_categories_list)
    scat_c = scat.add_parser("create")
    scat_c.add_argument("name")
    scat_c.add_argument("color", default="preset0", nargs="?")
    scat_c.set_defaults(func=cmd_categories_create)

    # contacts
    s_co = sub.add_parser("contacts", help="Manage contacts")
    sco = s_co.add_subparsers(dest="subcmd", required=True)
    sco.add_parser("folders").set_defaults(func=cmd_contacts_folders)
    sco_l = sco.add_parser("list")
    sco_l.add_argument("--folder-id")
    sco_l.set_defaults(func=cmd_contacts_list)
    sco_d = sco.add_parser("delete")
    sco_d.add_argument("--folder-id")
    sco_d.add_argument("--id", nargs="*")
    sco_d.add_argument("--ids-file")
    sco_d.add_argument("--permanent", action="store_true")
    sco_d.set_defaults(func=cmd_contacts_delete)

    # calendars
    s_cal = sub.add_parser("calendars", help="Inspect calendars and events")
    scal = s_cal.add_subparsers(dest="subcmd", required=True)
    scal.add_parser("list").set_defaults(func=cmd_calendars_list)
    scal_e = scal.add_parser("events")
    scal_e.add_argument("--calendar-id")
    scal_e.add_argument("--limit", type=int, default=100)
    scal_e.set_defaults(func=cmd_calendars_events)

    return p


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    try:
        return args.func(args)
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace")
        print(f"HTTP {err.code}: {body}", file=sys.stderr)
        return 1
    except Exception as err:
        print(f"Error: {err}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
