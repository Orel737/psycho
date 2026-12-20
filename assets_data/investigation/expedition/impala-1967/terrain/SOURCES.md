# Road materials

All nine texture maps come from [Poly Haven](https://polyhaven.com/license)
under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| File prefix | Material | Artist | Tile size |
| --- | --- | --- | --- |
| `asphalt` | [Asphalt Track](https://polyhaven.com/a/asphalt_track) | Dimitrios Savva | 2 × 2 m |
| `dirt` | [Stony Dirt Path](https://polyhaven.com/a/stony_dirt_path) | eye-candy.xyz | 2.17 × 2.17 m |
| `grass` | [Sparse Grass](https://polyhaven.com/a/sparse_grass) | Amal Kumar | 2 × 2 m |

The tiles retain the original 1024 × 1024 resolution. Only the JPEG encoding
has changed for delivery in the browser.

| File suffix | Poly Haven source | Sampling |
| --- | --- | --- |
| `-color.jpg` | Diffuse JPG | sRGB |
| `-normal.jpg` | Normal GL, 16-bit PNG | Linear tangent-space RGB, +Y |
| `-rough.jpg` | Rough JPG | Linear grayscale |

Color maps use JPEG quality 94. Normal and roughness maps use quality 96.
RGB maps use 4:4:4 sampling to retain fine detail in all three channels.
