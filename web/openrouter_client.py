"""OpenRouter intent tagger. The reply is accepted only if it is exactly one label.

The app validates order numbers, statuses and notes itself, so the model can only
suggest an intent. Any problem raises RuntimeError or ValueError so the caller falls
back to the built-in TF-IDF classifier.
"""
import os
import re
import time
from threading import Lock

import httpx

MODEL = os.getenv('OPENROUTER_MODEL', 'openrouter/free')
URL = 'https://openrouter.ai/api/v1/chat/completions'
COOLDOWN_SECONDS = 120
_lock = Lock()
_blocked_until = 0.0


def configured():
    return bool(os.getenv('OPENROUTER_API_KEY'))


def _post(url, headers, payload):
    """Single HTTP call, kept separate so tests can replace it."""
    return httpx.post(url, headers=headers, json=payload, timeout=8)


def choose(system, text, choices, prefix=''):
    """Return the one string from choices that the model names."""
    global _blocked_until
    key = os.getenv('OPENROUTER_API_KEY')
    if not key:
        raise RuntimeError('OPENROUTER_API_KEY is not set')
    with _lock:
        if time.monotonic() < _blocked_until:
            raise RuntimeError('OpenRouter paused after a rate limit')
    labels = [c.strip() for c in choices]
    clean = text.replace('<', '').replace('>', '')
    payload = {
        'model': MODEL,
        'temperature': 0,
        'max_tokens': 256,
        'messages': [
            {'role': 'system', 'content': f'{system} Answer with exactly one word from: {", ".join(labels)}.'},
            {'role': 'user', 'content': f'{clean}\n{prefix}'.rstrip()},
        ],
    }
    headers = {'Authorization': 'Bearer ' + key, 'X-Title': 'SmartOrderX2'}
    try:
        response = _post(URL, headers, payload)
    except httpx.HTTPError as err:
        raise RuntimeError('OpenRouter request failed') from err
    if response.status_code == 429:
        with _lock:
            _blocked_until = time.monotonic() + COOLDOWN_SECONDS
        raise RuntimeError('OpenRouter rate limit reached')
    if not response.is_success:
        raise RuntimeError(f'OpenRouter returned {response.status_code}')
    try:
        reply = response.json()['choices'][0]['message']['content']
    except (KeyError, IndexError, TypeError, ValueError) as err:
        raise RuntimeError('OpenRouter reply was not usable') from err
    if not isinstance(reply, str) or not reply.strip():
        raise RuntimeError('OpenRouter returned an empty reply')
    # Accept the reply only if exactly one label appears as a whole word.
    words = set(re.findall(r'[a-z]+', reply.lower()))
    found = [c for c, label in zip(choices, labels) if label.lower() in words]
    if len(found) != 1:
        raise ValueError('OpenRouter reply was not a single label: ' + repr(reply.strip()[:60]))
    return found[0]
