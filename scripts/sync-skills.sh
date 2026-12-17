#!/usr/bin/env bash
set -euo pipefail

# Mirrors canonical Agent Skills from .agents/skills/<skill> (Antigravity & Codex)
# into .claude/skills/<skill> (Claude Code) so all three harnesses stay in sync.
SKILLS=("myccs-workflow" "mobile-ux-audit")

mkdir -p .claude/skills
for SKILL in "${SKILLS[@]}"; do
  rm -rf ".claude/skills/${SKILL}"
  cp -R ".agents/skills/${SKILL}" ".claude/skills/${SKILL}"
  rm -rf ".claude/skills/${SKILL}/agents"
  echo "Synced ${SKILL} from .agents/skills/ -> .claude/skills/."
done
