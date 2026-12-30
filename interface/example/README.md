# The example adapter

A sample with no agent behind it: **Reword** removes extra spaces outside code, and it says it cannot do the other jobs.

1. Pick a name in lower-case letters, numbers and underscores, such as `my_adapter`.
2. Copy `adapter.py` to `~/.local/share/better-code-review/adapters/my_adapter/adapter` and make it executable with `chmod +x`.
3. Change `name` and the jobs in it, following the [interface](../INTERFACE.md).
4. In **Your agent adapter**, choose **Other**, type `my_adapter` and press **Connect**.
