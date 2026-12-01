# Drawing terrain for Tile Atlas

A repeat needs a shape you can follow across a join. Give a leaf a stem and an edge, or a rock face a crack that continues on the next tile. Keep enough ground around the subject that its silhouette survives at landscape scale. Study it at both 1×1 and 3×3.

| Slot requirement | Starter | Standard | Showcase |
| --- | ---: | ---: | ---: |
| Grid, pixels | 16×16 | 32×32 | 32×32 |
| Maximum mismatches on each pair of opposite edges | 2 | 1 | 0 |
| Substantial colours | 5 | 5 | 5 |
| Pixels per substantial colour | 3 | 11 | 11 |
| Distinct 2×2 patterns | 88 | 105 | 125 |
| Corner patches | 36 | 65 | 90 |
| Pixels joined to their own colour | 75% | 76% | 82% |
| Minimum texture distance | 3% | 4% | 5% |
| Points | 1 | 3 | 6 |

The matching base-branch item supplies the limits. Continue to use the [tile format](FORMAT.md), including its fixed palette, maximum 70% coverage per colour and 4,096-byte file limit.

## What the checker sees

**Substantial colours.** Give each of five shades at least 1% of the grid, rounded up to whole pixels. A single bright chip can be a useful accent. It takes more pixels for that chip to count as one of the main shades.

**Patterns and corners.** Slide a 2×2 window from every pixel, wrapping at both edges. Read the four colours in row order. Each different four-colour sequence counts once toward variety. A window with three identical pixels and one different pixel counts as a corner wherever it occurs. A bend in a contour often supplies a corner. Straight parallel furrows supply very few.

**Joined pixels.** A pixel counts once if it touches its own shade above, below, left or right, including across the join. The checker rounds the percentage down. Build small continuous shadows and planes of light. Scattered pixels can give many different 2×2 sequences while leaving a texture with little visible structure.

**Texture distance.** At each pixel sample the four corners of a square at offsets of 1, 2 and 4 pixels. For each square, count how many of its four edges join equal colours and how many of its two diagonals do likewise. Tally those pairs of counts in a separate histogram for each offset. Compare normalized histograms using half the sum of absolute bin differences, averaged across the three offsets and expressed as a percentage. For grids of different sizes the checker also doubles the smaller image by repeating its pixels and keeps the smaller distance. Rotations, mirrors, wrap shifts and palette renamings preserve the counts. Moving a highlight generally changes few bins. Change the widths, spacing and contours of the landforms to establish a different texture.

Meet the higher of your slot's distance and each installed neighbour's slot distance. The original exact pixel comparison under turns, mirrors and cyclic shifts still runs first. The three teaching plates and the founding format illustration are also comparison drawings for submissions. A distance rejection names the drawing, measured distance, target and shortfall.

## Study six tiles

| Tier | Passing study | Simplified study |
| --- | --- | --- |
| Starter | Copper Fern follows a diagonal stem through leaf tips and shadow. Its 113 patterns, 78 corners and 86% joined pixels clear the floor. [Pixels](../test/quality-witnesses/passing/p004.json) | Five Meadow Furrows has only 10 patterns and no corners. Turning one stripe into a connected cluster opens room for bends and shading. [Pixels](../test/quality-witnesses/lazy/p004.json) |
| Standard | Unfurling Croziers pairs two curved fiddleheads with emerging spears. It has 192 patterns, 220 corners and 93% joined pixels. [Pixels](../test/quality-witnesses/passing/p014.json) | Field Rows has 36 patterns and 40 corners. The slot needs 105 and 65. [Pixels](../test/quality-witnesses/lazy/p014.json) |
| Showcase | Bracken and Spore Cups layers four fronds over the ground. Eight substantial tones separate the cups, tips and shade. It has 362 patterns and 214 corners. [Pixels](../test/quality-witnesses/passing/p024.json) | Folded Turf repeats 38 patterns and has 70 corners. Even with exact seams it falls 87 patterns and 20 corners short. [Pixels](../test/quality-witnesses/lazy/p024.json) |

The three teaching seeds show a [starter bridleway](seeds/p001.json), [standard ripples](seeds/p002.json) and [showcase basalt](seeds/p003.json). The original three accepted files are recorded by ID and SHA-256 in [the historical list](../desk/legacy.json). Only publication of those exact bytes uses the old admission rules. The checker still compares new art with all installed artwork. A new file for a reopened slot faces the current floor.

## Check your drawing

Save your tile at the assigned path. For the first contributor slot run this command from the project folder.

```sh
node tools/desk-check/local.mjs tiles/p004.json
```

Look for an `ACCEPTED:` verdict. To check the starter study in place, run `node tools/desk-check/tile.mjs test/quality-witnesses/passing/p004.json`. New neighbours can change its distance verdict. Run `npm test` to reproduce all six studies against fixed founding references.

## Work budget

Each tile has at most 1,024 pixels. Colour, pattern, corner and adjacency measurements use one pass, four neighbour probes per pixel and one 2×2 window per pixel. A distance profile samples at most 3,072 squares and stores 45 bins. A comparison needs at most two 45-bin sums and one enlargement to 32×32. There are 33 possible installed IDs and four reference plates before deduplication. Exact matching uses eight orientations, at most 32 horizontal shifts per orientation and the existing cap of four row comparisons per row for the cyclic minimum.

**Your name beside a pixel landscape tile**

Tile Atlas shows your public handle beside the accepted terrain tile in its repeat preview. The credit stays with that sprite and appears on your contributor page.
