# The example provider

It does one job with no AI: **Improve with AI** removes extra spaces.
The extra spaces inside code go too, and the extension refuses that. Keep code as it is in your own.

## Copy it

1. Copy this folder to a place that will not move.
2. Pick an id in lower-case letters, numbers and underscores, such as `my_provider`.
3. Change `name` and the jobs in `provider.py`. The [interface](../../interface/INTERFACE.md) describes each job.
4. Make the file executable: `chmod +x provider.py`.
5. Check it, from the top of this repository:

   ```sh
   python3 interface/check_provider.py /full/path/to/provider.py
   ```

## Register it

1. Rename `com.better_code_review.example.json` to `com.better_code_review.` and your id.
2. In the file, set `name` to match, and `path` to the full path of your program.
3. Put the extension's id, from Preferences, in place of `EXTENSION_ID`.
4. Move the file to the folder for your system. See [Register your provider](../../interface/INTERFACE.md#register-your-provider).
5. Open Preferences, choose Another AI and type your id.
