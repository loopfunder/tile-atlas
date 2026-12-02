# Tile Atlas

Tile Atlas is a landscape built one repeating pixel-art tile at a time. Every
tile shares a 32-colour palette. Browse the landscape, select a patch for a
3×3 repeat preview, or use a tile link such as `#p002` to share it. Each tile's
entry includes the artist credit, dimensions, colour count, seam counts and
a download of the original JSON.

## Add a tile

1. [Open the Tile Atlas desk](https://loopfunder.com/help-build/tile-atlas) and pick an open tile slot. The matching `desk/items/p###.json` lists its path and limits.
2. Choose shapes and shading that meet the [quality floor for your tier](docs/QUALITY.md), then draw the pixels using the [format guide](docs/FORMAT.md).
3. Run `node tools/desk-check/local.mjs tiles/p004.json` with your slot path. Look for `ACCEPTED:`.
4. Open a pull request adding only that file, titled with the slot ID, using [the contribution rules](CONTRIBUTING.md).

**Your name beside a pixel landscape tile**

Tile Atlas shows your public handle beside the accepted terrain tile in its repeat preview. The credit stays with that sprite and appears on your contributor page.

The checker measures colour coverage, shape variety, connected shading, seam fit and texture distance from every accepted tile. Three [teaching seeds](docs/seeds/) and six [worked studies](test/quality-witnesses/) show the floor in pixels.

## Local preview and tests

Use Node 22. No packages to install and no site build step. Generate the data
index and serve the folder over HTTP.

```sh
npm run registry
npm run serve
```

Open `http://localhost:8080/`. The local registry does not consult history.
It credits seed art to Loopfunder and uses `unknown` for other tiles. The
Pages workflow regenerates the same index with credit from the most recent
adding commit, including builder credit when the desk opened the pull request.
Rebuild the index after adding, removing or changing a local tile.

```sh
npm test
```

For a no-Git checkout, `TILE_ATLAS_NO_GIT=1 npm test` runs the same suite with
the real-Git integration tests skipped. The checker, gate unit tests and
workflow tests still run.

## Repository layout

| Path | Purpose |
| --- | --- |
| `tiles/` | Accepted terrain tiles and the generated, ignored index |
| `src/palette.json` | Fixed shared palette |
| `index.html`, `src/` | Static landscape and 3×3 viewer |
| `desk/project.json`, `desk/items/` | Slot rules and base item specs |
| `desk/words.json` | Copy for the desk |
| `tools/desk-check/` | Gate, checker, item and reference-art generators |
| `tools/registry/` | Site index builder |

The repository's code is Apache-2.0. Tile art is CC BY 4.0. Credit the author
listed in the published index when reusing a tile. See [LICENSE](LICENSE),
[LICENSE-TILES](LICENSE-TILES) and [NOTICE](NOTICE).

## Repository setup for the creator

- Set Pages source to GitHub Actions.
- Set Actions workflow permissions to read repository contents and enable fork
  pull request workflows. The check runs with read-only repository access.
- Require the trusted desk check and owner review of protected workflow and
  checker changes on `main`. Block deletion and force pushes and restrict
  bypass to the creator. Configure the desk to verify the exact candidate
  revision against the current base before awarding credit and merging. A
  competing merge invalidates the earlier inventory comparison. The Pages
  index also checks the combined inventory and stops publication on a duplicate.
- Restrict creation of other branches with the desk's GitHub App on the bypass
  list so it can manage its `desk/` branches.
- The Pages workflow skips private repositories.

## Watch the atlas

Choose a plus on the terrain sheet to see that slot’s drawing brief. **Claim this spot**
opens the matching reservation on the project board. A flag identifies a claimed
tile and a check marks one under review. Select the terrain itself or a field-index
entry to inspect the published pixels and artist credit.

**Replay** (or `?replay=1`) has a position slider, playback speed and a return to
live. Earlier tiles whose artwork is gone appear as outlines. Tiles missing dates
appear in slot order after the dated history. The recorded atlas is also available
in [the original clip](shots/replay.webm) and [poster](shots/replay.jpg).

To export the interactive replay with an existing Playwright Chromium and ffmpeg,
serve the generated site as above, then run:

```sh
node tools/make-replay.mjs http://127.0.0.1:8080/ ./preview-shots
```

The optional tool writes `replay.webm` and `replay.jpg` in the chosen directory
(default `shots`). Set `REPLAY_PLAYWRIGHT` to an existing Playwright module path
if needed. Neither the viewer nor the checks require these tools.
