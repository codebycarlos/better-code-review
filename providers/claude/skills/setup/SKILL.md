---
name: setup
description: Connects the Better Code Review Chrome extension to Claude on this computer. Give the extension's ID from its Preferences.
argument-hint: EXTENSION_ID
disable-model-invocation: true
allowed-tools: Bash(python3 "${CLAUDE_PLUGIN_ROOT}/scripts/setup.py" *)
---
Setup has already run. This is its result:

!`python3 "${CLAUDE_PLUGIN_ROOT}/scripts/setup.py" '$ARGUMENTS'`

Show that result exactly as it is. Run nothing else.
