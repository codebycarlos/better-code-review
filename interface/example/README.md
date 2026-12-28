# The example adapter

A sample with one job and no AI: **Improve with AI** removes extra spaces. It leaves code as it is,
because the extension refuses an answer that changes code.

## Copy it

1. Pick a name in lower-case letters, numbers and underscores, such as `my_adapter`.
2. Copy `adapter.py` to `~/.local/share/better-code-review/adapters/my_adapter/adapter`.
3. Change `name` and the jobs in it. The [interface](../INTERFACE.md) describes each job.
4. Make it executable with `chmod +x`.
5. Check it, from the top of this repository:

   ```sh
   python3 interface/check_adapter.py ~/.local/share/better-code-review/adapters/my_adapter/adapter
   ```

6. In **Your AI**, choose **Other**, type `my_adapter` and press **Connect**.
