# Third-party credits

## Bundled browser assets

| Files | Package and version | License and text |
| --- | --- | --- |
| `web/vendor/papaparse.min.js` | Papa Parse 5.7.1 | MIT. The full license is next to the bundled script in [web/vendor/LICENSE](web/vendor/LICENSE). |
| `web/fonts/DejaVuSans.ttf`, `web/fonts/DejaVuSans-Bold.ttf`, `web/fonts/DejaVuSansMono.ttf` | DejaVu Fonts 2.37 | Bitstream Vera Font License and DejaVu public-domain changes. See the `Files: *` section of `web/fonts/LICENSE.txt` in the full repository. |

## Installed CLI and test dependencies

These packages are installed separately. Their distributions include their license files.

| Package and version | Use | License and text |
| --- | --- | --- |
| Papa Parse 5.7.1 | Node CLI and tests | MIT. `node_modules/papaparse/LICENSE`. |
| Playwright 1.65.1 | Browser tests | Apache License 2.0. `node_modules/playwright/LICENSE`, `NOTICE`, and `ThirdPartyNotices.txt` in that package. |
| Playwright Core 1.65.1 | Browser tests via Playwright | Apache License 2.0. `node_modules/playwright-core/LICENSE`, `NOTICE`, and `ThirdPartyNotices.txt` in that package. |
| Chromium Headless Shell 156.0.8078.4 | Browser used for validation | BSD 3-Clause for Chromium, with bundled third-party notices. `LICENSE.headless_shell` in the browser distribution. |
| pandas 2.3.3 | Python oracle test | BSD 3-Clause. `pandas-2.3.3.dist-info/LICENSE`. |
| NumPy 2.0.2 | Installed for the pandas oracle | BSD 3-Clause, with bundled notices. `numpy-2.0.2.dist-info/LICENSE.txt`. |
| python-dateutil 2.9.0.post0 | Installed for the pandas oracle | Apache License 2.0 and BSD 3-Clause. `python_dateutil-2.9.0.post0.dist-info/LICENSE`. |
| pytz 2025.2 | Installed for the pandas oracle | MIT. `pytz-2025.2.dist-info/LICENSE.txt`. |
| tzdata 2026.6 | Installed for the pandas oracle | Apache License 2.0. `tzdata-2026.6.dist-info/licenses/LICENSE` and `licenses/LICENSE_APACHE` within that license directory. |
| six 1.17.0 | Installed for the pandas oracle via python-dateutil | MIT. `six-1.17.0.dist-info/LICENSE`. |
