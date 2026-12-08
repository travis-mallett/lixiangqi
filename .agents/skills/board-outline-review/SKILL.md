---
name: board-outline-review
description: Check private analysis glow against the visible board contour whenever adding or changing a board, skin, geometry, orientation, texture or renderer.
---

# Board outline review

Build the assets and run `node scripts/board-outline-review.mjs` from the website root.
Open the resulting `data/local/board-outline-review.html`. Check every labelled
catalogue entry at both pulse extremes and on light and dark backgrounds.
Check each affected board in a live game with private analysis open too.
Rotate every supported orientation. Verify the outline at phone, intermediate
and desktop widths, including reduced motion.

The blue light must follow the painted outer edge, including bevels, corners,
transparent gutters, irregular silhouettes and hexagonal edges. A file rectangle,
viewBox, grid, capture rail, coordinate label or piece shadow is never the reference.
Check translucent artwork and accidental glow inside the playing field. Inspect
corners at high zoom and check for clipping where the board meets its container.
Keep theme adjustments intact. Repeat the check on corresponding native renderers.
Record the board and variant matrix and attach light and dark evidence.
