---
title: Planetary gearset
summary: A 4:1 reduction with three planets, a fixed ring and output through the carrier.
order: 1
facts:
  Type: Sample project
  Module: 2 mm
  Ratio: "4:1"
parts:
  Sun gear:
    note: The input. It turns four times for every turn of the carrier.
    Teeth: 18
    Pitch diameter: 36 mm
  Planet:
    note: Each planet meshes with the sun on one side and the ring on the other, so the load is shared three ways.
    Teeth: 18
    Pitch diameter: 36 mm
  Ring gear:
    note: Bolted down, so the planets have something to roll against.
    Teeth: 54
    Pitch diameter: 108 mm
  Carrier: The output. Its pins pass through the planets, and it turns as they roll around the ring.
---

This is a sample project, here to show how an assembly looks. Replace it with one of your own.

## How it works

The [ring gear](#part-ring-gear) is bolted down. The [sun gear](#part-sun-gear) is the input, and it drives three [planets](#part-planet) that roll around the inside of the ring. Their pins turn the [carrier](#part-carrier), which is the output.

With 18 teeth on the sun and 54 on the ring, the reduction is 1 + 54/18 = 4.

| Gear | Teeth | Pitch diameter |
|---|---|---|
| Sun | 18 | 36 mm |
| Planet | 18 | 36 mm |
| Ring | 54 | 108 mm |

## What to look at

Click any part, or its name in the list or in this text, to see what it does. Drag the **Explode** slider to lift the carrier off and see the gears. Or turn the model over to see the teeth meshing.
