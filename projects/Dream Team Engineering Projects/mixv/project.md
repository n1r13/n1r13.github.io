---
title: MixAbility V 0.5
summary: An example of what I envision the project will become.
order: 4
---
## Project Purpose
The purpose of this project was to explain to my team how I envisioned the features would interact with each other. The idea is to have different-sized modules that can be placed into the specified spaces.

## How It Works
The geometry for the array holes in the [base](#part-version-0-5-base) was specifically chosen so that the medium component could only be placed in one way (and the small array component could only be placed in two out of four orientations). The array modules themselves were designed to have a set of header pins that connect the rows of the breadboard to a protoboard sitting inside the module. This protoboard would host the male header pin and route it to a potentiometer (in these cases) or a push button (not shown).

Large knobs ([medium](#part-med-pot-knob) and [small](#part-small-pot-knob)) were designed and placed on top of the tips of the potentiometers, while a [top cover](#part-med-pot-cover) resting between the protoboard and the knob protected the circuitry. Bolts were placed in the corners to secure the halves of the protoboard shell. Wires would then route out of the breadboard in the designed slit.

## Reflection
I made this when we thought the project would be analog, which is why the pieces fit into a breadboard. It does not show how the button would be incorporated, as I knew the rotary encoder (at this time we were using a potentiometer) would be the difficult module to implement.

The idea with the analog components was to measure the voltage of each column and row at the same time. If a potentiometer was changed, the computer would have been able to see a change in both the column and the row. The buttons were wired to drive a whole column and row high when pressed. The wiring was also very elaborate and prevented us from expanding to more than two modules per row. I still think an analog system would work; it would just be more trouble than it's worth.

Overall, it was not a terrible iteration, as everything did fit. I am just glad we realized that we could not get by with just a breadboard, as the project has now become very interesting.
