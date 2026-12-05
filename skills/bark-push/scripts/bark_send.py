#!/usr/bin/env python3
"""Send one Bark notification without exposing the device URL."""
import argparse
import json
import os
from pathlib import Path
import stat
import sys
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


CREDENTIAL = Path.home() / '.config' / 'hermes-bark' / 'bark-url'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def load_endpoint(path=CREDENTIAL):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, encoding='utf-8') as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600:
            raise ValueError('Bark credential must be an owner-only 0600 file')
        endpoint = handle.read(4097).strip()
    parts = urlsplit(endpoint)
    if (len(endpoint) > 4096 or any(c.isspace() for c in endpoint) or parts.scheme != 'https'
            or not parts.hostname or not parts.path.strip('/') or parts.username is not None
            or parts.query or parts.fragment):
        raise ValueError('Invalid Bark device URL')
    return endpoint.rstrip('/')


def send(endpoint, payload):
    if not isinstance(payload, dict) or {'device_key', 'device_keys'} & payload.keys():
        raise ValueError('Use a JSON object without device routing fields')
    if not any(isinstance(payload.get(key), str) and payload[key].strip()
               for key in ('title', 'subtitle', 'body', 'markdown', 'ciphertext', 'id')):
        raise ValueError('Missing Bark notification content')
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
    request = Request(endpoint, data=data, headers={'Content-Type': 'application/json; charset=utf-8'}, method='POST')
    with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=8) as response:
        result = json.loads(response.read(65536))
        if response.status != 200 or not isinstance(result, dict) or result.get('code') != 200:
            raise ValueError('Bark did not accept the notification')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Validate the credential without network access')
    args = parser.parse_args()
    try:
        endpoint = load_endpoint()
        if args.check:
            print('Bark credential verified; no notification sent')
        else:
            send(endpoint, json.load(sys.stdin))
            print('Bark server accepted notification (HTTP 200, code 200)')
    except (OSError, ValueError) as error:
        # Do not log exceptions or server bodies that may include the device URL.
        print(f'Bark request not confirmed ({type(error).__name__})', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
