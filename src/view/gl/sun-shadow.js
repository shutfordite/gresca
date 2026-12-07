// The trees' soft cast shadows on the GL terrain: the shape of one tree's shadow along the Look's sun on the map's
// grid, which tile-bake.js casts into the rings' surface tiles (the terrain's own shadows are read along the sun
// through the height rings on the GPU: tile-textures.js sunTerrain). Pure: numbers in, numbers out.

/** Tunables of the trees' shadows. Lengths and widths are metres on the grid. */
export const SUN_SHADOW = Object.freeze({
 TREE_HEIGHT_M: 9,        // m, a tree's height (the same as the sprite, draw.js TREE_HEIGHT_M)
 TREE_MAX_LENGTH_M: 22,   // m, a tree's shadow is never longer than this (the sun is low: a forest stays readable)
 TREE_ROOT_HALF_WIDTH_M: 1.5, // m, half the shadow's width at the trunk (the crown's radius)
 TREE_TIP_HALF_WIDTH_M: 0.3,  // m, half the shadow's width at its tip
 TREE_SOFT_ROOT_M: 0.3,   // m, half the soft edge's width at the trunk
 TREE_SOFT_PER_M: 0.12,   // m of soft edge per m along the shadow (the tree's top is further up, so blurrier)
 TREE_STRENGTH: 0.55,     // 0..1, how much sun one tree's shadow takes away at its root
 TREE_TIP_FADE_FROM: 0.4, // 0..1 of the length where the shadow starts to fade out toward the tip
});

/**
 * How much of a tree's shadow covers the point `along` m away from the trunk (away from the sun) and `across` m to the
 * side, 0..1; length (m) is the shadow's length. 1 at the trunk, tapering and fading to the tip, soft at the edges
 * (wider soft edge further out), 0 past the tip. Pure.
 */
export function treeShadowCover(along, across, length) {
 const S = SUN_SHADOW;
 if (along > length + S.TREE_SOFT_ROOT_M + S.TREE_SOFT_PER_M * length) return 0;
 const t = Math.max(0, Math.min(1, along / length));
 const halfWidth = S.TREE_ROOT_HALF_WIDTH_M + (S.TREE_TIP_HALF_WIDTH_M - S.TREE_ROOT_HALF_WIDTH_M) * t;
 const soft = S.TREE_SOFT_ROOT_M + S.TREE_SOFT_PER_M * Math.max(0, along);
 const behind = Math.min(0, along); // behind the trunk the shadow is a rounded end
 const sideways = Math.sqrt(across * across + behind * behind); // (Math.hypot is several times slower)
 const edge = Math.max(0, Math.min(1, 0.5 + (halfWidth - sideways) / (2 * soft)));
 const fadeT = Math.max(0, Math.min(1, (t - S.TREE_TIP_FADE_FROM) / (1 - S.TREE_TIP_FADE_FROM)));
 return edge * (1 - fadeT * fadeT * (3 - 2 * fadeT));
}
