---
task: 0009-laptop-checks
status: discarded
---
INTENT: On Anantiz's laptop: load the Nix environment, run the golden test, and store RAM and time per block with gov run.
NEEDS:  PR 0 merged. First back up the old circuit-breaker-validator folder: look for unsaved work with git status --short and git log --oneline @{u}.. inside it. The laptop runs NixOS, so use the flake, not npm's Anvil. If direnv does not know use flake, it needs nix-direnv in the system config. gov run needs the measuring script to write a small JSON file, see the governance skill.
REFS:   [[playable-cow]]
WHY:    Claude works and tests in the cloud. The game first runs on the laptop when Anantiz plays it, in 0002.
