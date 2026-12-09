"""Startup error handling does not depend on GUI or downloader packages."""
import io
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch
import saga_bootstrap


class StartupTests(unittest.TestCase):
    def run_app(self, loader):
        log = io.StringIO()
        def report(kind, exc, tb, path, handle):
            handle.write(str(exc))
        try:
            with patch.object(saga_bootstrap, 'open_startup_log', return_value=(Path('startup.log'), log)), \
                 patch.object(saga_bootstrap, 'report_failure', side_effect=report) as failure:
                code = saga_bootstrap.run(loader)
                return code, log.getvalue(), failure.call_count
        finally:
            sys.excepthook = sys.__excepthook__
            threading.excepthook = threading.__excepthook__

    def test_import_failure_is_recorded(self):
        def crash():
            raise ModuleNotFoundError('missing GUI dependency')
        code, log, count = self.run_app(crash)
        self.assertEqual(code, 1)
        self.assertIn('missing GUI dependency', log)
        self.assertEqual(count, 1)

    def test_success_is_recorded(self):
        code, log, count = self.run_app(lambda: 0)
        self.assertEqual(code, 0)
        self.assertIn('exited normally', log)
        self.assertEqual(count, 0)

    def test_system_exit_error_is_recorded(self):
        def crash():
            raise SystemExit('server startup failed')
        code, log, count = self.run_app(crash)
        self.assertEqual(code, 1)
        self.assertIn('server startup failed', log)
        self.assertEqual(count, 1)
