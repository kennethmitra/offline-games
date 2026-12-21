---
name: Sonar Link
description: An illustrated signal cutter, a working table radio and a paper crew record.
colors:
  navy: "#193a40"
  hull: "#284c50"
  brass: "#ffbf60"
  canvas: "#eeeada"
  paper: "#fff9e9"
  ink: "#19363a"
  muted-ink: "#4d6260"
  rule: "#adaf99"
  readout: "#dbe4bd"
  readout-ink: "#243e33"
  join-key: "#f5edd4"
  field: "#fffdf3"
typography:
  wordmark:
    fontFamily: '"Fugaz One", "Barlow Condensed", "Arial Narrow", sans-serif'
    fontSize: "2.15rem"
    fontWeight: 400
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  headline:
    fontFamily: '"Barlow Condensed", "Arial Narrow", sans-serif'
    fontSize: "2.05rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.005em"
  readout:
    fontFamily: '"Barlow Condensed", "Arial Narrow", sans-serif'
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.1
  gauge-label:
    fontFamily: '"Barlow Condensed", "Arial Narrow", sans-serif'
    fontSize: "0.9rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.09em"
  body:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    lineHeight: 1.45
rounded:
  case: "0.88rem"
  sheet: "0.35rem"
  key: "0.45rem"
  field: "0.4rem"
spacing:
  desk-gap: "1.25rem"
  face-inset: "1rem"
  key-gap: "0.55rem"
components:
  radio-case:
    backgroundColor: "{colors.hull}"
    textColor: "{colors.paper}"
    rounded: "{rounded.case}"
  crew-sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
  radio-instrument:
    backgroundColor: "{colors.readout}"
    textColor: "{colors.readout-ink}"
    rounded: "{rounded.key}"
  host-key:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.key}"
    padding: "0.48rem 0.75rem"
  join-key:
    backgroundColor: "{colors.join-key}"
    textColor: "{colors.ink}"
    rounded: "{rounded.key}"
    padding: "0.48rem 0.75rem"
  send-key:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.paper}"
    rounded: "{rounded.key}"
  text-field:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "0.53rem 0.7rem"
---

# Sonar Link design system

## Overview

Original cartoon artwork places the group aboard a signal cutter, with signal flags above the deck and waves breaking at its bow. Each player operates the radio beneath the print and checks the paper sheet for the crew roster and radio log.

## Colors

Use hull teal for equipment and navy for its outlines. Brass identifies the host or link-check key. The crew’s join key is cream. On the warm canvas, use paper for records, ink for names and messages, muted ink for instructions and a fine rule between entries. The carrier and microphone share one pale green readout.

## Typography

Fugaz One sets the uppercase wordmark. Barlow Condensed Bold sets equipment headings, paper section titles and the carrier frequency, including its unit. Gauge labels use tracked capitals. Keep instructions, names and control labels in the system font. Use tabular numerals for readings, counts and times. Both display faces ship locally.

## Layout

On phones, show the radio first and the paper sheet below. At 45rem, place them side by side in a 1.12-to-1 grid with aligned top edges. The station shell grows to 78rem. At 65rem, widen the gap between the radio and sheet to 1.7rem and increase the carrier reading to 2.05rem. The cutter print spans the radio in a 3:1 frame with a clear lower edge.

Keep Host and Join within reach beneath the optional name. They share a row down to 19rem, where they stack. Preserve their labels when space is tight. The message field can shrink alongside Send, which keeps its full width.

## Elevation & Depth

Inset shadows recess the instrument face and give the radio keys a lower edge. A pressed key moves down one pixel. Respect reduced-motion preferences by keeping it still. The sheet lies flat, with a double top rule and thin section dividers.

## Shapes

The radio case has a heavy navy outline (3px) and softer corners than the paper sheet. Fields and keys are shallow rounded rectangles. Outline icons share a 24-unit grid, rounded ends and a 1.8-unit stroke. A circular lamp sits beside its phase label.

## Components

- **Radio.** Pair the carrier selector with the twelve-bar microphone meter. The meter responds to room sound. The phase lamp carries a short label such as “Listening” or “Transmitting.” Radio settings open beneath the main controls.
- **Keys and fields.** Radio action keys are at least 3rem high. The name fills its row. Text fields and the Send key are at least 2.87rem high. Give keyboard focus a visible 3px outline. Use pale gold on the hull, rust on paper and dark teal inside the readout.
- **Crew sheet.** Give the roster count and the name of the replying phone prominence. A roster entry requires a confirmed two-way exchange. Keep the local self-test result in its own section. The radio log lists newest entries first and labels each event in words.
- **Field guide.** Open instructions in a paper dialog with a sticky hull-colored heading and a close control. Keep the main station available when the reader closes the guide.
