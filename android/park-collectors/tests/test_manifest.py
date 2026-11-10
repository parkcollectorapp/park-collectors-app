"""Startup manifest contract; can also check a dumped, packaged manifest."""
import os
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
ANDROID = "{http://schemas.android.com/apk/res/android}"
MANAGE_DATA = "com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity"


class StartupManifestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = os.environ.get(
            "ANDROID_MANIFEST_UNDER_TEST",
            str(ROOT / "app/src/main/AndroidManifest.xml"),
        )
        cls.manifest = ET.parse(path).getroot()
        cls.application = cls.manifest.find("application")

    def test_launcher_and_settings_component_are_declared(self):
        activities = {
            activity.get(ANDROID + "name")
            for activity in self.application.findall("activity")
        }
        self.assertIn("com.google.androidbrowserhelper.trusted.LauncherActivity", activities)
        # Browser Helper calls setComponentEnabledSetting for this exact class,
        # even when the selected browser does not support site settings.
        self.assertIn(MANAGE_DATA, activities)

    def test_manage_space_points_to_declared_component(self):
        self.assertEqual(self.application.get(ANDROID + "manageSpaceActivity"), MANAGE_DATA)

    def test_settings_url_matches_launcher_url(self):
        def metadata(activity_name, key):
            activity = self.application.find(
                f"activity[@{ANDROID}name='{activity_name}']"
            )
            self.assertIsNotNone(activity)
            entry = activity.find(f"meta-data[@{ANDROID}name='{key}']")
            self.assertIsNotNone(entry)
            return entry.get(ANDROID + "value")

        self.assertEqual(
            metadata(MANAGE_DATA, "android.support.customtabs.trusted.MANAGE_SPACE_URL"),
            metadata(
                "com.google.androidbrowserhelper.trusted.LauncherActivity",
                "android.support.customtabs.trusted.DEFAULT_URL",
            ),
        )

    def test_settings_component_is_not_publicly_exported(self):
        activity = self.application.find(f"activity[@{ANDROID}name='{MANAGE_DATA}']")
        self.assertIsNotNone(activity)
        self.assertEqual(activity.get(ANDROID + "exported"), "false")


if __name__ == "__main__":
    unittest.main()
