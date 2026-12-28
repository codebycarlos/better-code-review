"""The Chrome extension's manifest and sources: valid MV3, a pinned key, minimal permissions, safe rendering, one contract version."""
import base64
import hashlib
import json
import re
import unittest
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent.parent
EXT = PLUGIN / "extension"
MANIFEST = json.loads((EXT / "manifest.json").read_text())
SVG_NAMESPACE = "http://www.w3.org/2000/svg"
SVG_DRAWERS = ("ui/kit.js", "ui/errors.js", "ui/reviewer-row.js", "content/checks.js", "content/menu.js", "panel/reviews.js",
               "ui/walkthrough-picture.js",
               "ui/walkthrough.js", "ui/confirm.js", "content/main.js")      # these draw their icons with createElementNS
SOURCES = [p for p in EXT.rglob("*") if p.is_file() and p.suffix in (".js", ".css") and "node_modules" not in p.parts and "tests" not in p.parts]


def extension_id(key):
    digest = hashlib.sha256(base64.b64decode(key)).hexdigest()[:32]
    return "".join(chr(ord("a") + int(c, 16)) for c in digest)


class TestManifest(unittest.TestCase):
    def test_it_is_a_valid_mv3_manifest(self):
        self.assertEqual(MANIFEST["manifest_version"], 3)
        self.assertTrue(re.fullmatch(r"\d+\.\d+\.\d+", MANIFEST["version"]))
        for field in ("name", "description"):
            self.assertTrue(MANIFEST[field].strip())
        self.assertLessEqual(len(MANIFEST["description"]), 132)
        self.assertTrue(MANIFEST["background"]["service_worker"].endswith(".js"))

    def test_the_key_is_pinned(self):
        der = base64.b64decode(MANIFEST["key"])
        self.assertEqual(der[:4], bytes.fromhex("30820122"))        # an RSA public key in DER form
        self.assertRegex(extension_id(MANIFEST["key"]), r"^[a-p]{32}$")

    def test_permissions_are_minimal(self):
        self.assertEqual(MANIFEST["permissions"], ["sidePanel", "storage"])
        self.assertEqual(MANIFEST["optional_permissions"], ["nativeMessaging"])
        self.assertLessEqual(set(MANIFEST.get("host_permissions", [])), {"https://github.com/*"})
        text = json.dumps([MANIFEST["permissions"], MANIFEST.get("host_permissions", []), [c["matches"] for c in MANIFEST["content_scripts"]]])
        for banned in ("<all_urls>", "*://*/*", "http://", "tabs", "scripting", "webRequest", "cookies"):
            self.assertNotIn(banned, text, banned)
        for script in MANIFEST["content_scripts"]:
            self.assertEqual(script["matches"], ["https://github.com/*"])

    def test_every_file_the_manifest_names_exists(self):
        names = [MANIFEST["background"]["service_worker"], MANIFEST["side_panel"]["default_path"]]
        for script in MANIFEST["content_scripts"]:
            names += script["js"] + script.get("css", [])
        for name in names:
            self.assertTrue((EXT / name).is_file(), name)

    def test_the_main_script_list_loads_the_switch_before_the_script_that_reads_it(self):
        main = [s for s in MANIFEST["content_scripts"] if "lib/off.js" in s["js"]][0]["js"]
        self.assertIn("lib/switch.js", main)
        self.assertLess(main.index("lib/switch.js"), main.index("lib/off.js"))

    def test_every_listed_icon_exists(self):
        listed = dict(MANIFEST["icons"], **{"action-" + k: v for k, v in MANIFEST["action"]["default_icon"].items()})
        self.assertEqual(set(MANIFEST["icons"]), {"16", "32", "48", "128"})
        for size, name in listed.items():
            path = EXT / name
            self.assertTrue(path.is_file(), name)
            self.assertEqual(path.read_bytes()[:8], b"\x89PNG\r\n\x1a\n", name)
        self.assertTrue((EXT / "icons" / "icon.svg").is_file())
        self.assertTrue((EXT / "icons" / "LICENSE-octicons.txt").is_file())

    def test_the_helper_manifest_names_this_extension(self):
        host = (PLUGIN / "helper" / "host.py")
        self.assertTrue(host.is_file())
        self.assertIn(extension_id(MANIFEST["key"]), (EXT / "CONTRACT.md").read_text())


class TestSources(unittest.TestCase):
    def test_review_text_never_goes_through_html(self):
        for path in SOURCES:
            code = re.sub(r"//[^\n]*|/\*.*?\*/", "", path.read_text(), flags=re.S)
            for banned in ("innerHTML", "insertAdjacentHTML", "outerHTML", "document.write", "eval(", "new Function", "importScripts('http", "<script"):
                self.assertNotIn(banned, code, "%s uses %s" % (path.relative_to(EXT), banned))

    def test_no_remote_code_or_urls(self):
        for path in SOURCES:
            for url in re.findall(r"https?://[^\s'\"`)]+", path.read_text()):
                # The SVG namespace names no server: createElementNS needs the string, and nothing fetches it.
                if url == SVG_NAMESPACE and path.relative_to(EXT).as_posix() in SVG_DRAWERS:
                    continue
                self.assertTrue(url.startswith(("https://github.com", "https://cli.github.com")), "%s names %s" % (path.relative_to(EXT), url))

    def test_only_the_anchors_folder_names_githubs_markup(self):
        for path in SOURCES:
            if "anchors" in path.parts or path.name == "overlay.css":
                continue
            code = path.read_text()
            for needle in ("data-tagsearch-path", "file-header", "diff-table", "end_commit_oid", "data-line-number"):
                self.assertNotIn(needle, re.sub(r"//[^\n]*", "", code), "%s names %s" % (path.relative_to(EXT), needle))

    def test_no_thread_of_its_own_is_drawn(self):
        self.assertFalse((EXT / "content" / "threads.js").exists())
        for path in SOURCES:
            code = re.sub(r"//[^\n]*|/\*.*?\*/", "", path.read_text(), flags=re.S)
            self.assertNotIn("PRR.thread", code, path.name)

    def test_one_contract_version_everywhere(self):
        js = (EXT / "lib" / "protocol.js").read_text()
        version = int(re.search(r"version: (\d+)", js).group(1))
        self.assertIn("# Message contract, version %d" % version, (EXT / "CONTRACT.md").read_text())
        self.assertIn("PROTOCOL = %d" % version, (PLUGIN / "helper" / "ops" / "__init__.py").read_text())
        for state in re.findall(r"'([a-z-]+)'", re.search(r"state: Object\.freeze\(\[(.*?)\]\)", js, re.S).group(1)):
            self.assertIn("`%s`" % state, (EXT / "CONTRACT.md").read_text(), state)

    def test_the_toolbar_button_opens_the_side_panel_which_holds_the_switch_and_has_the_icons(self):
        self.assertNotIn("default_popup", MANIFEST["action"])
        page = (EXT / "panel" / "panel.html").read_text()
        for name in ('"../lib/switch.js"', '"controls.js"', 'role="switch"'):
            self.assertIn(name, page)
        self.assertIn("openPanelOnActionClick: true", (EXT / "sw.js").read_text())

    def test_every_reply_state_of_the_helper_modules_is_in_the_contract(self):
        js = (EXT / "lib" / "protocol.js").read_text()
        states = set(re.findall(r"'([a-z-]+)'", re.search(r"state: Object\.freeze\(\[(.*?)\]\)", js, re.S).group(1)))
        for module in (PLUGIN / "helper" / "ops").glob("*.py"):
            for state in re.findall(r"HostError\(\"([a-z-]+)\"", module.read_text()):
                self.assertIn(state, states, "%s raises %s" % (module.name, state))

    def test_the_service_worker_sets_caller_on_every_message_to_the_helper(self):
        sw = (EXT / "sw.js").read_text()
        self.assertEqual(sw.count("sendNativeMessage"), 1)
        self.assertRegex(sw, r"\{ caller: caller")
        self.assertNotIn("msg.caller", sw, "the sender never chooses its own caller")

    def test_the_side_panel_holds_the_unfinished_list_and_the_inbox_and_asks_no_helper(self):
        page = (EXT / "panel" / "panel.html").read_text()
        named = re.findall(r'(?:src|href)="([^"]+)"', page)
        self.assertEqual(named, ["../ui/base.css", "panel.css", "tour.css", "../options/options.html#ai", "https://github.com/codebycarlos/better-code-review/issues/new?template=feedback.yml", "https://github.com/codebycarlos/better-code-review/issues/new?template=bug.yml", "../lib/protocol.js", "../lib/render.js", "../lib/switch.js", "../lib/feedback.js", "../lib/keep.js", "../lib/seen.js", "../lib/inbox.js", "../ui/kit.js", "../ui/toast.js", "../ui/markdown.js", "../ui/styles.js", "../ui/menu.js", "../ui/notice.js", "../ui/textbox.js", "../ui/copy-prompt.js", "../ui/set-status.js", "../ui/comment-block.js", "../ui/private-note.js", "../ui/progress-strip.js", "../ui/submit-check.js", "../ui/confirm.js", "../ui/errors.js", "../ui/reviewer-state.js", "../ui/reviewer-row.js", "../vendor/dagre/dagre.min.js", "../ui/walkthrough-picture.js", "../ui/walkthrough.js", "reviews.js", "inbox.js", "controls.js", "tour.js", "panel.js"])
        self.assertNotIn("tablist", page, "the panel has one view and no tab strip")
        self.assertNotIn("sendNativeMessage", (EXT / "panel" / "panel.js").read_text())
        self.assertEqual(MANIFEST["side_panel"]["default_path"], "panel/panel.html")
        self.assertIn("open-side-panel", MANIFEST["commands"])

    def test_the_switch_is_one_stored_flag_and_every_loop_tests_it(self):
        self.assertEqual((EXT / "lib" / "switch.js").read_text().count("const KEY = 'prr.enabled';"), 1)
        for path in SOURCES:
            # The preferences and consent pages keep their own keys; no content script may.
            if path.suffix == ".js" and path.name not in ("switch.js", "settings.js", "options.js", "keep.js", "backup.js", "seen.js", "panel.js", "provider.js", "inbox.js", "sw.js", "controls.js", "consent.js", "settings-file.js"):
                # reply.js keeps one list of its own, the check results you closed: never the switch or the consent
                text = re.sub(r"chrome\.storage\.local\.(get\(HIDDEN_KEY\)|set\(\{ \[HIDDEN_KEY\])", "", path.read_text())
                self.assertNotIn("chrome.storage", text, "%s reads storage itself" % path.relative_to(EXT))
        main = MANIFEST["content_scripts"][0]["js"]
        self.assertLess(main.index("content/anchors/page.js"), main.index("lib/off.js"))
        self.assertLess(main.index("lib/off.js"), main.index("content/block.js"))
        self.assertEqual([s["js"] for s in MANIFEST["content_scripts"] if s.get("run_at") == "document_start"], [["lib/switch.js", "lib/settings.js", "content/tidy-github.js"]])
        # A loop is a content script that watches the page. Each tests the switch itself or asks the page anchors, which test it.
        for name in main:
            code = (EXT / name).read_text()
            if name.startswith("content/") and "new MutationObserver" in code and "anchors" not in name:
                self.assertRegex(code, r"PRR\.isOff\(\)|A\.pageContext\(\)", name)

    def test_the_helper_collects_the_requests_of_every_module(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("ext_host_for_test", PLUGIN / "helper" / "host.py")
        host = importlib.util.module_from_spec(spec)
        import sys
        sys.path.insert(0, str(PLUGIN / "helper"))
        spec.loader.exec_module(host)
        modules = {p.stem for p in (PLUGIN / "helper" / "ops").glob("*.py") if p.stem != "__init__"}
        self.assertEqual(modules, {"checks", "comments", "conventions", "github", "parts", "reviews", "start", "status", "threads", "ai_jobs",
                                   "store", "github_comments", "runner",
                                   "replies", "since", "walkthrough", "settings_file"})
        for name in ("hello", "list_reviews", "get_review", "get_part", "pending_comments",
                     "conventions", "start_review", "cancel_review", "review_status", "github_info", "pr_checks", 
                     "pr_comments", "delete_ai",
                     "ai_start", "ai_result", "ai_cancel",
                     "reply_send", "reply_facts", "since_check",
                     "walkthrough_start", "walkthrough_get", "walkthrough_cancel"):
            self.assertIn(name, host.OPS)
        for name in ("delete_kind", "since", "note", "prompt_text", "all_reviews", "archive", "pr_state"):
            self.assertNotIn(name, host.OPS, "%s was removed" % name)
        for name in host.OPS:
            self.assertIn("`%s`" % name, (EXT / "CONTRACT.md").read_text(), name)

    def test_the_removed_requests_are_named_nowhere_in_the_extension(self):
        scripts = [name for entry in MANIFEST["content_scripts"] for name in entry["js"]]
        for name in ("content/since.js", "ui/since.js"):
            self.assertNotIn(name, scripts)
            self.assertFalse((EXT / name).exists(), name)
        constants = (EXT / "lib" / "protocol.js").read_text()
        for gone in ("delete_kind", "DELETE_KIND", "'since'", "SINCE"):
            self.assertNotIn(gone, constants, gone)
        for path in [p for p in EXT.rglob("*.js") if "node_modules" not in p.parts and "tests" not in p.parts]:
            code = re.sub(r"//[^\n]*|/\*.*?\*/", "", path.read_text(), flags=re.S)
            for gone in ("delete_kind", "DELETE_KIND", "op.SINCE", ".decisions"):
                self.assertNotIn(gone, code, "%s still names %s" % (path.name, gone))
        for module in (PLUGIN / "helper" / "ops").glob("*.py"):
            for gone in ("decisions_of", "page-decisions.json", "feedback.json", "delete_kind"):
                self.assertNotIn(gone, module.read_text(), "%s still names %s" % (module.name, gone))


if __name__ == "__main__":
    unittest.main()
