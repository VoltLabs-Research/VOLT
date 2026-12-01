// The colours the models bake for an atom type: SpatialAssembler's TYPE_COLORS (include/colors.h),
// row t for type t, clamped to the last row. A type's swatch in a table has to be the colour its atoms
// draw in the viewport.
const ATOM_TYPE_COLORS = [
    'rgb(128 128 128)',
    'rgb(255 68 68)',
    'rgb(68 255 68)',
    'rgb(68 68 255)',
    'rgb(255 255 68)',
    'rgb(255 68 255)',
    'rgb(68 255 255)',
    'rgb(153 153 153)'
] as const;

export const getAtomTypeColor = (type: number): string => {
    if(!Number.isFinite(type)) return 'var(--muted)';
    return ATOM_TYPE_COLORS[Math.min(Math.max(0, Math.floor(type)), ATOM_TYPE_COLORS.length - 1)];
};
