"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

Deterministic prompt checks (design 8.4), the Python mirror of checks.ts. They back
validate_submitted_prompt (manual or reviewed prompts). Both languages are tested against the same
shared fixtures (tests/fixtures/comfyui/checks.json). Codes, severities, order and messages are
identical to the TypeScript module (message text keeps the TypeScript wording, e.g. "avoidTerms[0]").

Issue messages are short and content-free (field paths, counts, role names only). They never
contain field text or avoid terms.

Context and fields are dicts with snake_case keys:
  fields: prompt, style, arrangement, lyrics (all strings)
  ctx:    roles, background ('none' | 'greenscreen'), avoid_terms, manual,
          targets {prompt, style, sections, lyric_lines}
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Optional

from .errors import ComfyError

KINDS = ("image", "edit", "video", "instrumental", "song")
ROLES = ("image 1", "image 2", "image 3")

CHECK_CODES = (
    "empty",
    "too-long",
    "placeholder",
    "roles-missing",
    "roles-extra",
    "video-input-ref",
    "instrumental-style",
    "arrangement-line",
    "song-tags",
    "song-lines",
    "song-vocal",
    "count",
    "markdown",
    "filler",
    "out-of-task",
    "avoid-term",
)


@dataclass
class CheckIssue:
    path: str
    severity: str  # 'fail' | 'warn'
    code: str
    message: str


@dataclass
class SubmittedResult:
    ok: bool
    errors: list
    warnings: list


DEFAULT_TARGETS = {
    "image": {"prompt": 100},
    "edit": {"prompt": 120},
    "video": {"prompt": 120},
    "instrumental": {"style": 50, "sections": 5},
    "song": {"style": 50},
}

MAX_TEXT = 10_000
FIELD_NAMES = ("prompt", "style", "arrangement", "lyrics")
REQUIRED = {
    "image": ("prompt",),
    "edit": ("prompt",),
    "video": ("prompt",),
    "instrumental": ("style", "arrangement"),
    "song": ("style", "lyrics"),
}
_TARGET_KEYS = ("prompt", "style", "sections", "lyric_lines")

_A = re.ASCII  # JavaScript's \b, \d and \w are ASCII-only
_TAG_LINE = re.compile(r"^\s*\[[^\[\]\n]+\]\s*$")
_PLACEHOLDER = re.compile(r"<[^<>]*>")
_VOCAL = re.compile(r"\b(vocals?|voice|singer|sung|choir|rap(per)?|male|female|tenor|soprano|alto|baritone|falsetto|duet)\b", re.I | _A)
_FILLER = re.compile(r"\b(masterpiece|best quality|8k|4k)\b", re.I | _A)
_IMAGE_N = re.compile(r"\bimage\s*#?\s*(\d+)\b", re.I | _A)
_VIDEO_REF = re.compile(r"\b(image\s*#?\s*\d+|the image|source image|reference image|supplied image|input image|the picture)\b", re.I | _A)
_GREEN = re.compile(r"\b(green\s?screen|chroma[- ]key|transparent background)\b", re.I | _A)
_MD_HEADING = re.compile(r"^\s{0,3}#{1,6}(\s|$)", re.M)
_MD_BOLD = re.compile(r"\*\*|__")
_MD_LIST = re.compile(r"^\s*([-*•+]|\d+[.)])\s+\S", re.M | _A)
_MD_LABEL = re.compile(r"^\s*(image prompt|prompt|subject|scene|camera|lighting|style)\s*:", re.I | re.M)
_PARAGRAPHS = re.compile(r"\n\s*\n")


def _length(s: str) -> int:
    """JavaScript string length (UTF-16 code units), so limits match the TypeScript module."""
    return len(s.encode("utf-16-le")) // 2


def _num(n) -> str:
    return str(int(n)) if isinstance(n, float) and n.is_integer() else str(n)


# ---- bands (mirrors acceptedRange/band in the LLM module's validation.ts) ----

def _accepted_range(target, min_slack):
    # Wider than the LLM module's +-30/+-60 (owner decision, design 15.2 item 2):
    # accepted -30% to +100% (100 words -> 70-200); fail below -60% or above +200%.
    soft_low = max(target * 0.3, min_slack)
    soft_high = max(target * 1.0, min_slack)
    hard_low = max(target * 0.6, min_slack * 2)
    hard_high = max(target * 2.0, min_slack * 2)
    return (
        (max(1, math.floor(target - soft_low)), math.ceil(target + soft_high)),
        (max(1, math.floor(target - hard_low)), math.ceil(target + hard_high)),
    )


def _count_words(s: str) -> int:
    return len(s.split())


def _lines(s: str) -> list:
    return re.split(r"\r?\n", s)


def _band_issue(path, what, actual, target, min_slack, manual) -> Optional[CheckIssue]:
    if actual == 0:
        return None  # reported by the 'empty' rule
    ok, warn = _accepted_range(target, min_slack)
    if ok[0] <= actual <= ok[1]:
        return None
    in_warn = warn[0] <= actual <= warn[1]
    return CheckIssue(
        path,
        "warn" if in_warn or manual else "fail",
        "count",
        f"{what}: {actual} (target {_num(target)}, accepted {ok[0]}-{ok[1]})",
    )


# ---- validation of the programmer's input ----

def _bad(detail: str) -> ComfyError:
    return ComfyError("config", detail=detail)


def _is_pos_number(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0


def _validate_input(kind, fields, ctx) -> None:
    if not isinstance(kind, str) or kind not in KINDS:
        raise _bad("Unknown prompt kind.")
    if not isinstance(fields, dict):
        raise _bad("Prompt fields must be an object.")
    for name in FIELD_NAMES:
        v = fields.get(name)
        if v is not None and not isinstance(v, str):
            raise _bad(f"Field {name} must be a string.")
    if not isinstance(ctx, dict):
        raise _bad("The check context must be an object.")
    bg = ctx.get("background")
    if bg is not None and bg not in ("none", "greenscreen"):
        raise _bad("Invalid background.")
    terms = ctx.get("avoid_terms")
    if terms is not None and (not isinstance(terms, (list, tuple)) or any(not isinstance(t, str) for t in terms)):
        raise _bad("avoid_terms must be an array of strings.")
    targets = ctx.get("targets") or {}
    if not isinstance(targets, dict):
        raise _bad("targets must be an object.")
    for k, v in targets.items():
        if k not in _TARGET_KEYS:
            raise _bad(f"Unknown target {k}.")
        if not _is_pos_number(v):
            raise _bad(f"Target {k} must be a positive number.")
    if kind == "edit":
        roles = ctx.get("roles")
        if not isinstance(roles, (list, tuple)) or len(roles) == 0 or any(r not in ROLES for r in roles):
            raise _bad("Kind 'edit' needs ctx roles with image 1, image 2 or image 3.")


def _term_hits(text: str, term: str) -> bool:
    t = term.strip()
    if not t:
        return False
    first_word = t[0].isalpha() or t[0].isnumeric()
    last_word = t[-1].isalpha() or t[-1].isnumeric()
    # (?=...) finds overlapping candidates; boundaries are Unicode letters or numbers (JS \p{L}\p{N})
    for m in re.finditer("(?=(" + re.escape(t) + "))", text, re.I):
        start, end = m.start(), m.start() + len(m.group(1))
        if first_word and start > 0 and (text[start - 1].isalpha() or text[start - 1].isnumeric()):
            continue
        if last_word and end < len(text) and (text[end].isalpha() or text[end].isnumeric()):
            continue
        return True
    return False


# ---- checks ----

def check_prompt_fields(kind: str, fields: dict, ctx: Optional[dict] = None) -> list:
    """Hard checks (severity 'fail') and warnings ('warn') for the kind's required fields."""
    ctx = {} if ctx is None else ctx
    _validate_input(kind, fields, ctx)
    manual = ctx.get("manual") is True
    targets = {**DEFAULT_TARGETS[kind], **(ctx.get("targets") or {})}
    background = ctx.get("background") or "none"
    issues: list = []

    def add(path, severity, code, message):
        issues.append(CheckIssue(path, severity, code, message))

    names = [n for n in FIELD_NAMES if n in REQUIRED[kind]]
    for name in names:
        text = fields.get(name) or ""
        if not text.strip():
            add(name, "fail", "empty", "empty")
            continue
        if _length(text) > MAX_TEXT:
            add(name, "fail", "too-long", f"{_length(text)} characters (maximum {MAX_TEXT})")
        if _PLACEHOLDER.search(text):
            add(name, "fail", "placeholder", "unresolved <...> placeholder")

        if name == "prompt":
            if kind == "edit":
                supplied = list(dict.fromkeys(ctx.get("roles") or []))
                missing = [r for r in supplied if not re.search(r"\b" + r + r"\b", text, re.I | _A)]
                if missing:
                    add(name, "fail", "roles-missing", f"missing role names: {', '.join(missing)}")
                nums = {int(r[6:]) for r in supplied}
                extra = []
                for m in _IMAGE_N.finditer(text):
                    n = int(m.group(1))
                    if n not in nums and n not in extra:
                        extra.append(n)
                if extra:
                    add(name, "fail", "roles-extra", f"roles not supplied: {', '.join(f'image {n}' for n in extra)}")
            if kind == "video" and _VIDEO_REF.search(text):
                add(name, "fail", "video-input-ref", "refers to the input image")
            if targets.get("prompt") is not None:
                b = _band_issue("prompt", "words", _count_words(text), targets["prompt"], 2, manual)
                if b:
                    issues.append(b)
            if (
                _MD_HEADING.search(text)
                or _MD_BOLD.search(text)
                or _MD_LIST.search(text)
                or _MD_LABEL.search(text)
                or _PARAGRAPHS.search(text.strip())
            ):
                add(name, "warn", "markdown", "Markdown, list, label or several paragraphs")
            if kind == "image" and re.search(r"\bimage\s*#?\s*\d+\b", text, re.I | _A):
                add(name, "warn", "out-of-task", "image N in a task without references")
            if background == "none" and _GREEN.search(text):
                add(name, "warn", "out-of-task", "background-removal wording while background is none")

        if kind == "instrumental" and name == "style":
            if not re.search("instrumental", text, re.I) or not re.search("no vocals", text, re.I):
                add(name, "fail", "instrumental-style", 'style needs "instrumental" and "no vocals"')
            if targets.get("style") is not None:
                b = _band_issue("style", "words", _count_words(text), targets["style"], 2, manual)
                if b:
                    issues.append(b)
        if kind == "instrumental" and name == "arrangement":
            bad_lines = []
            n = 0
            for i, line in enumerate(_lines(text)):
                if not line.strip():
                    continue
                n += 1
                if not _TAG_LINE.search(line):
                    bad_lines.append(i + 1)
            if bad_lines:
                add(name, "fail", "arrangement-line", f"lines that are not one bracketed tag: {', '.join(map(str, bad_lines))}")
            if targets.get("sections") is not None:
                b = _band_issue("arrangement", "items", n, targets["sections"], 1, manual)
                if b:
                    issues.append(b)
        if kind == "song" and name == "style":
            if not _VOCAL.search(text):
                add(name, "fail", "song-vocal", "style names no vocal character")
            if targets.get("style") is not None:
                b = _band_issue("style", "words", _count_words(text), targets["style"], 2, manual)
                if b:
                    issues.append(b)
        if kind == "song" and name == "lyrics":
            non_empty = [line for line in _lines(text) if line.strip()]
            tags = sum(1 for line in non_empty if _TAG_LINE.search(line))
            sung = len(non_empty) - tags
            if tags == 0:
                add(name, "fail", "song-tags", "no section tag line")
            if sung == 0:
                add(name, "fail", "song-lines", "no sung lines")
            if targets.get("lyric_lines") is not None:
                b = _band_issue("lyrics", "items", sung, targets["lyric_lines"], 1, manual)
                if b:
                    issues.append(b)

        if _FILLER.search(text):
            add(name, "warn", "filler", "filler wording")
        for i, term in enumerate(ctx.get("avoid_terms") or []):
            if term.strip() and _term_hits(text, term):
                add(name, "warn", "avoid-term", f"avoidTerms[{i}] appears in {name}")

    def rank(issue: CheckIssue) -> int:
        return names.index(issue.path) * 100 + (0 if issue.severity == "fail" else 50) + CHECK_CODES.index(issue.code)

    return [issue for _, issue in sorted(enumerate(issues), key=lambda p: (rank(p[1]), p[0]))]


def validate_submitted_prompt(kind: str, fields: dict, ctx: Optional[dict] = None) -> SubmittedResult:
    """For edited or hand-written prompts: counts deviate as warnings only (manual defaults to true)."""
    ctx = {} if ctx is None else ctx
    if not isinstance(ctx, dict):
        raise _bad("The check context must be an object.")
    manual = ctx.get("manual")
    issues = check_prompt_fields(kind, fields, {**ctx, "manual": True if manual is None else manual})
    errors = [i for i in issues if i.severity == "fail"]
    return SubmittedResult(not errors, errors, [i for i in issues if i.severity == "warn"])
