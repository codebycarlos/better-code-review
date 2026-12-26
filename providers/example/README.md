# The example provider

A sample with one job and no AI: **Improve with AI** removes extra spaces. It also removes them inside code,
which the extension refuses, so leave code alone in your own.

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
3. Replace `EXTENSION_ID` with the extension's id, shown in Preferences under **Your AI** when you choose **Other**.
4. Move the file to the folder for your system. See [Register your provider](../../interface/INTERFACE.md#register-your-provider).
5. In **Your AI**, choose **Other**, type your id as the connection name and press **Connect**.
