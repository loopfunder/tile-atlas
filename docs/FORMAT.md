# Tile format

Add one regular UTF-8 JSON file at the work item's `slot_path`, such as
`tiles/p004.json`. Slots run from `p001` through `p033`, including three
already filled seed slots. Your pull request title is the slot ID. The file
can be up to 4,096 bytes, including whitespace. Use one JSON object with the
four fields below. Duplicate keys, the keys `__proto__`, `constructor` and
`prototype`, non-finite numbers, nesting beyond the top object and a single
nested container, a byte order mark, and raw NUL bytes are rejected.

| Field | Meaning |
| --- | --- |
| `id` | A string equal to the slot ID and the filename without `.json`. |
| `title` | A 1–60 code-point title. Use Unicode letters, combining marks, numbers, regular spaces, apostrophes (`'` and `’`) or hyphens (`-`). Start with a letter or number and end with a letter, number or mark. Default-ignorable code points are rejected. |
| `kind` | One of `grass`, `water`, `stone`, `sand`, or `snow`, in lowercase. |
| `rows` | An array of strings. There must be exactly `size` rows with exactly `size` indexes in each. Row 0 is the top and index 0 is the left. |

## Complete example

The [quality guide](QUALITY.md) gives each tier’s measured limits, passing examples and local checks.

This historical format example is the founding tile at `tiles/p001.json`. Its 69 distinct patches fall nineteen short of the current starter floor. See the [current starter drawing](seeds/p001.json).

```json
{
  "id": "p001",
  "title": "Clover Fell",
  "kind": "grass",
  "rows": [
    "cbaaaaaaaaaaaaac",
    "aca9aaaabaa9aaaa",
    "aa9bcaaaaacb9aaa",
    "a9bcbcaaacbcb9aa",
    "abbecaaaaacdbaaa",
    "aacbaaaaaaabcaaa",
    "aaacabaaaaacaaaa",
    "aaaaaa9aaaaaaaaa",
    "aaaaa9bcaaaabaaa",
    "aaaa9bcbcaaa9aba",
    "aaaaabdcaaacb9aa",
    "a9aaacbaaacbcb9a",
    "9bcabacaaaaceba9",
    "bcbcaabaaaaabc9b",
    "bdcaaaaaaaaacaab",
    "cbaaaaaaaaaaaaac"
  ]
}
```

## Palette and colour coverage

The fixed [32-colour palette](../src/palette.json) maps lowercase characters
`0–9` and `a–v` to opaque colours. Each character is one pixel. For example,
`0` is Ink and `v` is Blossom. Use at least four different indexes and let
no index cover more than 70% of the grid. The maximum per colour is 179
pixels on a 16×16 tile and 716 on a 32×32 tile. The checker counts pixels
exactly with whole-number arithmetic.

## Repeat seams

For each row compare the first and last pixel. Count the rows where those
pixels differ. Separately, for each column compare its first and last pixel
and count the differences. Each count must be at most the item's
`seam_tolerance`. A mismatched corner can affect both counts. All comparisons
use palette indexes, with equality required for a pair to match.

| Contributor slots | Size | Maximum differing pixels per pair of edges |
| --- | ---: | ---: |
| `p004`–`p013` | 16×16 | 2 |
| `p014`–`p023` | 32×32 | 1 |
| `p024`–`p033` | 32×32 | 0 |

The checker loads `size` and `seam_tolerance` from the matching item on the
base branch. Compare your own version at 3×3 scale too. Identical outer pixels
can still produce a visible stripe or awkward repetition.

## Original art

The checker rejects an exact match with any merged tile of the same size after
any combination of quarter turns, mirrors and horizontal and vertical shifts
with wraparound. It compares every pixel and ignores ID, title and kind for
this test. The additional [texture distance check](QUALITY.md) measures colour-independent shapes across three scales, including between grid sizes. Submit original art you have the rights to license.

## Run the check

From the project root, use Node 22 and run:

```sh
node tools/desk-check/local.mjs tiles/p004.json
```

Substitute your own path. Look for `ACCEPTED:` followed by size, colour count,
dominant-colour pixel count, and the left/right and top/bottom seam counts.
A rejection prints the rule and, where applicable, the row and column to
change. The local wrapper skips the file at its own slot when comparing against
your checkout. The pull request gate additionally verifies the title, file mode,
and that the slot is unfilled on the base branch and only one file was added.

Start with two or three broad colour clusters, then add a fourth shade as
small highlights or shadows. Sketch details that enter one edge and continue
from the opposite edge. Use similar contrast and detail on both sides of
each seam. For a quick visual check, run `npm run registry` and `npm run serve`,
then open your tile at `http://localhost:8080/#p004` with your slot ID.
