---
name: Last Light
description: An illustrated cutter, a playable sea chart, and private orders for a table of captains.
colors:
  command-coral: "#ff9b62"
  command-ink: "#292e27"
  gold: "#f5c370"
  course-gold: "#ffe2a1"
  deep: "#082e36"
  order-panel: "#153f43"
  order-key: "#234e4e"
  selected-key: "#ead098"
  parchment: "#f3d9a5"
  paper-ink: "#223b38"
  cream: "#fff0c9"
  flag-blue: "#65b4ee"
  flag-gold: "#f4bc55"
  flag-coral: "#fa8467"
  flag-jade: "#67c8a6"
  flag-violet: "#bb98df"
  flag-azure: "#73d8de"
typography:
  display:
    fontFamily: '"Last Light Display", Georgia, serif'
    fontSize: "clamp(69px, 19vw, 114px)"
    fontWeight: 400
    lineHeight: 0.85
    letterSpacing: "-0.035em"
  headline:
    fontFamily: '"Last Light Display", Georgia, serif'
    fontSize: "clamp(26px, 7vw, 46px)"
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: "-0.035em"
  title:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.16
  body:
    fontFamily: '"Trebuchet MS", system-ui, sans-serif'
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "15px"
    fontWeight: 700
  control:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.05
  command:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.05
rounded:
  label: "3px"
  field: "5px"
  key: "7px"
  outline: "8px"
  command: "10px"
  circle: "50%"
spacing:
  tight: "4px"
  key-gap: "6px"
  inline: "8px"
  row-gap: "12px"
  inset: "16px"
components:
  button-primary:
    backgroundColor: "{colors.command-coral}"
    textColor: "{colors.command-ink}"
    typography: "{typography.command}"
    rounded: "{rounded.command}"
    padding: "8px 13px"
  button-secondary:
    backgroundColor: "transparent"
    typography: "{typography.control}"
    rounded: "{rounded.outline}"
    padding: "8px 13px"
  captain-name:
    backgroundColor: "#ffebbd"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.field}"
    padding: "8px 11px"
    width: "100%"
  chart-navigation:
    backgroundColor: "#123b3d"
    textColor: "#e7d8a8"
  action-key:
    backgroundColor: "{colors.order-key}"
    textColor: "#f1e2b5"
    typography: "{typography.control}"
    rounded: "{rounded.key}"
    padding: "6px"
  action-key-selected:
    backgroundColor: "{colors.selected-key}"
    textColor: "#24453e"
    typography: "{typography.control}"
    rounded: "{rounded.key}"
    padding: "6px"
  objective-card:
    backgroundColor: "#f1d49b"
    textColor: "#29443d"
    width: "100%"
    padding: "9px 15px 10px 12px"
  captain-flag:
    width: "32px"
    height: "34px"
  beat-key:
    width: "44px"
    height: "44px"
  order-rail:
    backgroundColor: "#0c333b"
---

# Design System: Last Light

## Overview

**Creative North Star: "Secret orders at sea"**

Last Light opens like a painted maritime adventure poster. The ivory cutter crosses the foreground under an orange pennant. The Lighthouse beam cuts through the space beneath the title. Keeping the lettering and launch button separate from the painting lets both stay readable as the crop changes.

At the table, the artwork helps captains play. Roofs mark Home, a gantry marks the Yard, a waterwheel marks the Tidal Station, and the striped Lighthouse anchors the center. The same four illustrations appear on the chart, in site inspection, and during the reveal. Parchment carries information a captain reads. Dark teal holds the controls they operate.

**Key Characteristics:**

- Hand-painted gouache, ink contours, and warm lights against deep water.
- A numbered flag follows each captain through setup, orders, and the reveal.
- A gold wake and a TO pennant identify the plotted course.
- The flagship opens sideways so each crew assignment lines up with a room.

## Colors

### Primary

Command coral and dark command ink mark the prominent action on each screen, from **Set sail** to **Seal orders**. The inset highlight keeps the edge visible against sea and paper.

### Secondary

Brass gold picks out navigation marks. The paler course gold draws the plotted wake. Order keys lift from dark teal to warm parchment when pressed. In setup, where the field itself is parchment, the selected option fills with dark teal.

### Tertiary

Four flags follow seat order. Blue is 1, Gold is 2, Coral is 3 and Jade is 4. These swatches travel with the seat even when a captain has a custom name.

**The Numbered Flag Rule.** Keep the same number and swatch on a captain’s badge, ownership marks, and public reveal flag. Pair the number with the captain’s name in the reveal key.

### Neutral

Deep teal surrounds the painted water. The order panel sits one shade lighter. Cream letters carry commands on teal. Dark green ink carries explanations on parchment. Fine olive and brass rules group neighboring rows.

## Typography

The bundled Fugaz One face, registered as Last Light Display, gives the title and headings their forward lean. The cover stacks LAST above LIGHT, rotates the pair four degrees, and uses an ivory face with warm printed edges. Section headings use the same face at normal rotation. Objective and dialog titles have smaller, contextual sizes.

Bundled Barlow Condensed Bold, registered as Last Light Condensed, fits ship names, station names, buttons, and counts in tight spaces. It supplies the standard control (19px), primary command (22px), and secondary label (15px). Trebuchet MS carries the body text (15px) and explanatory sheet copy (14px with 1.45 line height). Resource values use tabular numerals.

## Layout

In portrait, the captain and resources share the top bar. The objective and its next-card preview sit directly above the map. Ship intel and standings sit just below it. Course, action, and crew controls follow in reading order. The bottom rail has safe-area padding and reserved space in the scrolling page.

Each chart fits the phone width. The four Homes sit in the corners around the Lighthouse. Gold routes mark scoring straits. On Tern Sound, tinted shallows enclose each home economy and a 2× label marks each frontier port. **Available routes** lists the same choices as the map. Short phones (up to 680px tall and under 740px wide) condense the objective to a tappable summary. The opening summary includes the chart’s twist. The sheet shows both full cards. In short landscape (up to 430px tall and under 740px wide), the order rail returns to the page flow.

From 740px wide, a shared header spans the chart and an orders column. The chart takes the larger share (1.75fr to 0.95fr) of a frame up to 1200px wide. The rail sits at the foot of the orders column. With at least 650px of height, the crew control shows the illustrated flagship above its label. Parchment dialogs become centered from 620px wide.

**The Seal Orders Rule.** Keep the predicted beat and energy cost beside Seal orders. Leave the home island, its label, and the approach to the destination visible above the fixed portrait rail.

## Elevation & Depth

Elliptical bases and a short shadow lift the island pieces above the water. A dark stroke beneath the wake separates it from the dotted connections. The primary button has inset light and dark edges plus a small diffuse shadow. Setup and results use double brass rules and a soft page shadow. A modal dims the chart and casts a shadow upward from its parchment edge.

## Shapes

A captain’s shield tapers to a point. On the replay boat it becomes a flag on a mast, with space for a large seat number. A short pennant sits inside the selected destination label. Circular beat markers, clock discs, and berth lights carry counts or timing. The mostly rectangular order controls have gently rounded corners. Bottom sheets round their upper corners (17px) and keep the lower edge flush with the phone.

## Components

- **Objective card.** Keep the current title, value when scored, and next objective on the same parchment strip. Tapping anywhere on the strip opens the full cards.
- **Sea chart.** Tern Sound stays north-up for the whole table. Zoom in centers on the planning captain’s ship and allows panning. Compact charts rotate the current captain’s Home into the lower-left corner. Available destinations have light oval bases. Regional chart sites have a 44px phone hit area. Compact chart sites use 46px. Sail changes the course. Inspect opens the island’s ownership, berths, and ships.
- **Orders.** Stay and Boost sit next to the course in words. Lift and Fire are independent room choices. A pressed key changes fill, ink, and border. Fire opens a list of rivals and a choice of Engine, Winch or Guns. An outlined button handles secondary actions. The name field uses a pale fill and an external label. Keyboard focus uses a light ring on teal and a dark teal ring on paper.
- **Flagship stations.** Engine, Hold, Winch and Guns run from left to right on the cutaway. The three deck slots sit between adjacent rooms. A solid bot marker and the name below it identify a staffed room. A dashed marker and the word Empty identify a vacancy. Reserve names have their own row.
- **Handoff.** The next captain’s large numbered flag sits on a compass rose. The captain opens their own orders from this screen. Sealed and waiting screens show delivery or table status.
- **Round reveal.** Reuse the island illustrations and place each boat on its reported route. Group shared arrivals in rows of up to three. Highlight the actor and site for the selected beat, with the fleet key beneath the chart. Four numbered stops and a result flag allow direct review. Reduced motion opens at the result.

**The Course Rule.** Bow each plotted leg around the island art. Give the gold dashed wake an arrowhead and put the TO pennant beside the destination name.

## Do's and Don'ts

### Do

- **Do** repeat the four island silhouettes wherever a captain needs to recognize a place.
- **Do** keep a written course, beat, and cost alongside their visual marks.
- **Do** update both the station markers and the named roster when the planned crew changes.

### Don't

- **Don't** use color alone to identify a captain in the reveal.
- **Don't** shrink a crowded chart until the islands lose their tap areas.
- **Don't** expose private orders on the pass-the-phone handoff.
