---
title: MixAbility PCBs
summary: Four circuit boards for MixAbility, with plug-in rotary knob modules and the array they connect to.
order: 1
models:
  small-rotary-male:
    title: Small rotary
    note: The smallest knob module. A PIC16F15244 microcontroller reads the rotary encoder, and a six-pin header on the back plugs into any spot on the array.
    Size: 26 × 26 mm
  medium-rotary-male:
    title: Medium rotary
    note: The small module's circuit on a board that covers two spots of the array. One header carries the signals, and three unwired headers hold the board in place.
    Size: 59 × 26 mm
  large-rotary-male:
    title: Large rotary
    note: The same circuit again, covering a 2 × 2 block of the array with the knob in the middle. It shares its microcontroller layout with the medium module, so both run the same firmware.
    Size: 59 × 59 mm
  female-array-8:
    title: Array
    note: The board the modules plug into. It has eight spots with four six-pin sockets each, a socket that connects to a Teensy 4.1, and a 74HC138 decoder that selects which spot is being talked to.
    Size: 70.5 × 127.5 mm
---
