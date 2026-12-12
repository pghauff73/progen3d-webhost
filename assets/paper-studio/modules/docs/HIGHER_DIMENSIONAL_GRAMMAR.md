# 4D geometry in ProGen3D

Open an example in the desktop editor or put either descriptor inside an existing `!I(...)` statement. Standard grammar arguments, materials, transformations and `t` expressions apply. The geometry source in this version is `hypercube(halfSide)`, a typed four-dimensional cell complex with 16 vertices, 32 edges and eight cubic boundary cells.

| Descriptor | Grammar options | 3D output |
| --- | --- | --- |
| `Project4` | Required `hypercube(halfSide)`. Optional `rotate(plane angle)`, `eye(4.2)`, `near(0.1)`, `radius(0.02)` and `segments(10)`. | Edge tubes after clipping to `eye - w >= near` and scaling XYZ by `eye/(eye-w)`. Edge radius is in the 3D output. Projection has no collision or physical-volume evidence. |
| `Slice4` | Required `hypercube(halfSide)` and `plane(nx ny nz nw offset)`. Optional `rotate(plane angle)`. | A closed triangulated solid in an orthonormal frame on `nx*x+ny*y+nz*z+nw*w=offset`. Its mesh has local volume and convex collision evidence. An empty intersection or a contact with only a point, line or plane emits no primitive. |

Angles are in radians. The order of the letters gives the sign convention for each rotation. For example, a positive `rotate(xw ...)` takes positive X toward positive W. You can repeat `rotate` up to 64 times. Rotations run in order. The first four plane coefficients may be any nonzero normal vector. Scaling all five plane arguments by the same positive factor gives the same section. Half-side, eye distance, near distance and edge radius are positive lengths in metres. Edge tessellation supports 3 to 64 sides.

Try the [projection](../native-samples/Tesseract_Project4.p3d), [static section](../native-samples/Tesseract_Slice4.p3d), and [moving section](../native-samples/Tesseract_Animated_Slice4.p3d). With a half-side of one and `plane(1 1 1 1 offset)`, 0 gives a regular octahedron with volume 32/3 m³, 2 gives a regular tetrahedron with volume 8/3 m³, and 4 touches one vertex. A cut at `plane(0 0 0 1 1)` includes an entire cubic boundary cell with volume 8 m³.

`Slice4` takes its points from 4D edge intersections. Face tags retain the source boundary-cell index. Mesh generation uses the existing native 3D coordinate and triangle-area limits. Cuts very close to a vertex event are snapped within the 3D mesh tolerance. Use standalone primitives for animated sections that may disappear. Nested descriptors such as `CompoundShape` still require every child to yield triangles.

