---
title: MixAbility PCBs
summary: Circuit boards for the MixAbility project, featuring rotary encoders, push buttons, and the array board they plug into.
order: 1
models:
  small-rotary-male:
    title: Small Rotary Male
    note: The smallest knob module. This module sets the size of the entire system, so I wanted to make it as small as possible. It features on-board programming pins and a 6-pin header for SPI communication (VDD, VSS, SDI, SDO, SCK, CS).
  medium-rotary-male:
    title: Medium Rotary Male
    note: The Medium and Large modules are proportional to how many "small components" they take up. This medium component functions the exact same way as the Small Rotary Male module, it just takes up two spaces.
  large-rotary-male:
    title: Large Rotary Male
    note: Just like the Medium module, this module functions just like the Small Rotary Male module, but this time it takes up a total of four spaces. You might notice the additional pin headers that are unwired. These pins are used to secure the modules to the Female Array during use. 
  female-array-8:
    title: Female Array (8 modules)
    note: The board the modules plug into. It has eight spots with four, six-pin sockets each. These allow the board to be connected in any orientation and still function properly. Each of the spots are connected to the Teensy 4.1 via the 5x2 connection and are enabled with a 74HC138 decoder.

---
## Project Purpose
The purpose of these boards was to let knob and button modules of different sizes plug into one shared array, where a central Teensy 4.1 can read all of them.

## How It Works
Each rotary item uses a PIC16F15244 microcontroller to read the rotary encoder data and communicate to a central Teensy 4.1 via SPI. The button modules do the same but only update the button's state.

The male components are then connected to the female array, which acts as a funnel for translating info between the various microcontrollers and the Teensy. Each microcontroller is wired to only one "space" in the female array and is enabled with a signal from the 74HC138 decoder.

## Reflection
In the future, I am considering either adding LEDs to each male component or expanding the female array to 12 or 16 modules. The current issue is power management, though.
