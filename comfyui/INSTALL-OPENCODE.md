# Install this skill in OpenCode

OpenCode does not load skills directly from a ZIP archive. Extract the archive and copy the entire `comfyui` directory to one of these locations:

## Project-specific installation

```text
<project>/.opencode/skills/comfyui/SKILL.md
```

## Global installation

```text
~/.config/opencode/skills/comfyui/SKILL.md
```

Claude-compatible and agent-compatible locations are also supported:

```text
<project>/.claude/skills/comfyui/SKILL.md
<project>/.agents/skills/comfyui/SKILL.md
~/.claude/skills/comfyui/SKILL.md
~/.agents/skills/comfyui/SKILL.md
```

The directory must be named exactly `comfyui` because the frontmatter name is `comfyui`.

After copying the directory, restart OpenCode or start a new OpenCode session. The skill should appear as `comfyui` in the native skill list.

## If it remains hidden

Check that:

1. The file is named exactly `SKILL.md`.
2. The structure is `skills/comfyui/SKILL.md`, not `skills/comfyui/comfyui/SKILL.md`.
3. No other installed skill also uses `name: comfyui`.
4. `opencode.json` does not deny the skill:

```json
{
  "permission": {
    "skill": {
      "comfyui": "allow"
    }
  }
}
```

5. The active agent has not disabled the skill tool with `tools.skill: false`.
