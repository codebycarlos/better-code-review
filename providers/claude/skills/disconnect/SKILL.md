---
name: disconnect
description: Removes the connection between the Better Code Review Chrome extension and Claude on this computer.
disable-model-invocation: true
allowed-tools: Bash(python3 "${CLAUDE_PLUGIN_ROOT}/scripts/setup.py" *)
---
The connection has already been removed. This is the result:

!`python3 "${CLAUDE_PLUGIN_ROOT}/scripts/setup.py" --remove`

Show that result exactly as it is. Run nothing else.
