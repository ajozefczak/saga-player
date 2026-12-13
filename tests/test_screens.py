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
        # no saved mini spot: bottom-right corner of the primary screen, 24 px margins
        self.assertEqual(start["mini"], (LEFT[2] - saga_app.MINI_SIZE[0] - 24, LEFT[3] - saga_app.MINI_SIZE[1] - 24))

    def test_mini_size_is_reapplied_with_scale_and_frame(self):
        # 2.5: the mini player gets its full client height back even if it was created too short
        self.assertEqual(saga_app.mini_window_size(1.0), saga_app.MINI_SIZE)
        self.assertEqual(saga_app.mini_window_size(1.5, (2, 2)),
                         (round(saga_app.MINI_SIZE[0] * 1.5) + 2, round(saga_app.MINI_SIZE[1] * 1.5) + 2))

    def test_place_mini_resizes_a_short_window(self):
        shell = saga_app.Shell()
        moves = []
        with patch.object(saga_app.winpos, "work_areas", return_value=[LEFT]), \
                patch.object(saga_app.winpos, "window_scale", return_value=1.25), \
                patch.object(saga_app.winpos, "frame_extra", return_value=(0, 0)), \
                patch.object(saga_app.winpos, "window_rect", return_value=(0, 0, 475, 140)), \
                patch.object(saga_app.config, "load", return_value={"mini": {"rect": [1000, 800, 1475, 940]}}), \
                patch.object(saga_app.winpos, "move", side_effect=lambda *a, **k: moves.append((a, k))):
            shell._place_mini()
        (title, rect), kwargs = moves[0]
        self.assertEqual(title, saga_app.MINI_TITLE)
        self.assertTrue(kwargs.get("resize"))
        self.assertEqual(rect[3] - rect[1], round(saga_app.MINI_SIZE[1] * 1.25))

    def test_fit_mini_grows_upwards_and_stays_on_screen(self):
        shell = saga_app.Shell()
        moves = []
        with patch.object(saga_app.winpos, "work_areas", return_value=[LEFT]), \
                patch.object(saga_app.winpos, "window_scale", return_value=1.0), \
                patch.object(saga_app.winpos, "frame_extra", return_value=(0, 0)), \
                patch.object(saga_app.winpos, "window_rect", return_value=(1516, 876, 1896, 1016)), \
                patch.object(saga_app.winpos, "move", side_effect=lambda *a, **k: moves.append(a[1])):
            shell.fit_mini(170)
            shell.fit_mini(150)  # never shrinks below what was already asked for
            shell.fit_mini(9999)  # capped
        self.assertEqual(moves[0], (1516, 846, 1896, 1016))
        self.assertEqual(len(moves), 2)
        self.assertEqual(moves[1][3] - moves[1][1], saga_app.MINI_MAX_HEIGHT)

    def test_no_monitor_information_lets_pywebview_center(self):
        with patch.object(saga_app.winpos, "work_areas", return_value=[]):
            self.assertEqual(saga_app.initial_positions({"window": {}, "mini": {}}),
                             {"main": (None, None), "mini": (None, None)})


if __name__ == "__main__":
    unittest.main()
