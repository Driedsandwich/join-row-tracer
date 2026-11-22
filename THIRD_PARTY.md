# Local third-party files

No external font or package source was queried during this implementation.

| Files | Version / license evidence | Local source used |
| --- | --- | --- |
| `web/fonts/DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`, `DejaVuSansMono.ttf` | Unmodified font files; Bitstream Vera redistribution terms and DejaVu public-domain changes in `web/fonts/LICENSE.txt` | `/usr/share/fonts/truetype/dejavu/`; notices from `/usr/share/doc/fonts-dejavu-core/copyright` |
| `web/vendor/papaparse.min.js` | Papa Parse 5.7.1, MIT; `web/vendor/LICENSE` | Locally installed copy of the supplied core's pinned dependency |
| `node_modules/papaparse` | 5.7.1; MIT | Installed from the npm registry at the pinned version |
| `node_modules/playwright`, `node_modules/playwright-core` | 1.65.1; Apache-2.0 files included in the packages | Same local dependency directory; test-only |

The Debian notices file includes a separate section for Debian packaging.
The font binaries use the font license in its `Files: *` section; no font
binary was modified or renamed. Exact font-version metadata beyond these
locally supplied files was not externally verified.

The bundled sample is verbatim text from `fixtures/equipment.csv` and
`fixtures/usage.csv`, not generated illustrative data.
