"""Multi-monitor placement: saved windows stay reachable when a screen disappears."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
os.environ["APPDATA"] = tempfile.mkdtemp(prefix="saga-test-")  # never touch real settings
sys.path.insert(0, str(ROOT))

from saga import config, screens  # noqa: E402
import saga_app  # noqa: E402

LEFT = (0, 0, 1920, 1040)          # primary, taskbar at the bottom
RIGHT = (1920, 0, 4480, 1400)      # second monitor to the right


class GeometryTests(unittest.TestCase):
    def test_window_on_connected_screen_stays_put(self):
        rect = (2000, 100, 3300, 960)
        self.assertEqual(screens.fit(rect, [LEFT, RIGHT]), rect)

    def test_window_on_disconnected_screen_moves_to_primary(self):
        moved = screens.fit((2000, 100, 3300, 960), [LEFT])
        self.assertTrue(screens.reachable(moved, [LEFT]))
        self.assertEqual((screens.width(moved), screens.height(moved)), (1300, 860))
        self.assertLessEqual(moved[2], LEFT[2])

    def test_partly_visible_window_keeps_position_when_grabbable(self):
        rect = (1700, 200, 2900, 900)  # 220 px of title bar still on the primary screen
        self.assertEqual(screens.fit(rect, [LEFT]), rect)

    def test_sliver_is_not_reachable(self):
        rect = (1880, 200, 3080, 900)  # only 40 px left on screen
        self.assertFalse(screens.reachable(rect, [LEFT]))
        self.assertTrue(screens.reachable(screens.fit(rect, [LEFT]), [LEFT]))

    def test_title_bar_above_screen_is_not_reachable(self):
        self.assertFalse(screens.reachable((100, -50, 900, 600), [LEFT]))
        self.assertEqual(screens.fit((100, -50, 900, 600), [LEFT])[1], 0)

    def test_window_bigger_than_remaining_screen_is_shrunk(self):
        moved = screens.fit((2000, 0, 4400, 1400), [LEFT])
        self.assertEqual(moved, (0, 0, 1920, 1040))

    def test_mini_corner(self):
        self.assertEqual(screens.corner((380, 136), LEFT), (1516, 880, 1896, 1016))

    def test_saved_rect_parsing(self):
        self.assertEqual(screens.from_saved([1, 2, 3, 4]), (1, 2, 3, 4))
        for bad in (None, {}, [1, 2, 3], [1, 2, 1, 4], ["a", 2, 3, 4]):
            self.assertIsNone(screens.from_saved(bad))


class PersistenceTests(unittest.TestCase):
    def test_window_and_mini_positions_round_trip(self):
        config.save_window(1400, 900, rect=(2000, 100, 3400, 1000), maximized=False)
        config.save_window(None, None, rect=(1920, 0, 4480, 1400), maximized=True)  # maximized keeps old size
        config.save_mini((4000, 1200, 4380, 1336))
        saved = config.load()
        self.assertEqual((saved["window"]["width"], saved["window"]["height"]), (1400, 900))
        self.assertEqual(saved["window"]["rect"], [1920, 0, 4480, 1400])
        self.assertTrue(saved["window"]["maximized"])
        self.assertEqual(saved["mini"]["rect"], [4000, 1200, 4380, 1336])

    def test_initial_positions_rescue_windows_from_missing_monitor(self):
        settings = {"window": {"width": 1300, "height": 860, "rect": [2000, 100, 3300, 960]},
                    "mini": {"rect": [4000, 1200, 4380, 1336]}}
        with patch.object(saga_app.winpos, "work_areas", return_value=[LEFT]), \
                patch.object(saga_app.winpos, "scale_factor", return_value=1.5):
            start = saga_app.initial_positions(settings)
        main_x, main_y = start["main"]
        self.assertLess(main_x * 1.5 + 1300, LEFT[2] + 2)
        self.assertGreaterEqual(main_y, 0)
        mini_x, mini_y = start["mini"]
        self.assertLessEqual(mini_x * 1.5 + 380 * 1.5, LEFT[2] + 1)
        self.assertLessEqual(mini_y * 1.5 + 136 * 1.5, LEFT[3] + 1)

    def test_initial_positions_keep_connected_monitor(self):
        settings = {"window": {"rect": [2000, 100, 3300, 960]}, "mini": {}}
        with patch.object(saga_app.winpos, "work_areas", return_value=[LEFT, RIGHT]), \
                patch.object(saga_app.winpos, "scale_factor", return_value=1.0):
            start = saga_app.initial_positions(settings)
        self.assertEqual(start["main"], (2000, 100))
        self.assertEqual(start["mini"], (1516, 880))  # no saved mini spot: primary corner

    def test_no_monitor_information_lets_pywebview_center(self):
        with patch.object(saga_app.winpos, "work_areas", return_value=[]):
            self.assertEqual(saga_app.initial_positions({"window": {}, "mini": {}}),
                             {"main": (None, None), "mini": (None, None)})


if __name__ == "__main__":
    unittest.main()
