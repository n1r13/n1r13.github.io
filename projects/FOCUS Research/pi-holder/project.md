---
title: Raspberry Pi Holder
summary: Experimenting with compliant spring mechanisms for securing hardware during testing.
order: 13
facts:
  Type: FOCUS project
parts:
  Pi:
    note: The outline of our Raspberry Pi board.
    explode: down
   
  Saddle:
    note: The main structure that was screwed into the Pi module and interacted with the locking mechanism.
    explode: up
    
  Center:
    note: This structure was bolted to the bottom of the stand and applied support underneath the Saddle, keeping it flush with the bottom of the structure.
    explode: stay
    
  Spring:
    note: This is the compliant locking mechanism that keeps the Saddle from moving. For assembly purposes, the spring is already under a small amount of stress when placed into the center. Once the center has been attached, the spring can no longer fall out of the attachment. As the Saddle slides along the Center module's track, it gently compresses the Spring until the ends of the Spring fall into the keyholes of the Saddle. Upon securing the Saddle, the Spring keeps the Pi in place until a significant amount of force is used to pull the module out of the locking mechanism.
    explode: up

  Cross Bar:
    note: The Cross Bar is essential to keep the two back legs of the Saddle from bending out and weakening the locking mechanism. 
    explode: down

---
## Project Purpose
The purpose of this project was to create a secure attachment point that kept the Raspberry Pi module from falling while the FOCUS Camera was in use or being transported. 

## How It Works

The [center](#part-center) is secured underneath an aluminum plate that serves as the base for the project. Before it is secured, the [spring](#part-spring) is nestled in its cutout, waiting for the [saddle](#part-saddle) to be slid into place. As the saddle slides along the center's rails, it gently compresses the ends of the spring until it reaches its locking position. Then, the spring's tabs jump into place and securely hold onto the saddle until a significant amount of force is applied to pull it out. The [cross bar](#part-cross-bar) keeps the back pillars of the saddle from bowing out and is placed below where the center slides into place.

## Reflection

This was my first attempt at testing compliant mechanisms as the PhD student wanted a cheap way to quickly place and remove the Pi boards. The parts had to attach underneath a pre-constructed plate and ensure that the board did not slide or fall out during testing or transport. This solution worked very well and taught me multiple lessons including designing compliant mechanisms and how to defend specific design choices. 
