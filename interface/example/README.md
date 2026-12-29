# The example adapter

A sample with one job and no AI: **Improve with AI** removes extra spaces outside code.

1. Pick a name in lower-case letters, numbers and underscores, such as `my_adapter`.
2. Copy `adapter.py` to `~/.local/share/better-code-review/adapters/my_adapter/adapter` and make it executable with `chmod +x`.
3. Change `name` and the jobs in it, following the [interface](../INTERFACE.md).
4. Check it, from the top of this repository:

   ```sh
   python3 interface/check_adapter.py ~/.local/share/better-code-review/adapters/my_adapter/adapter
   ```

5. In **Your AI adapter**, choose **Other**, type `my_adapter` and press **Connect**.
