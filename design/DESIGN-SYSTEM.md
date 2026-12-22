# THE LAB. — Neon Editorial Design System v0.1

**Scope:** landing page only. Future student tools and a reusable ChatGPT skill are not approved or created yet.

## Visual direction

Dark, confident and editorial. Strong condensed display typography; spacious readable body text; mint, icy blue and violet iridescent accents. Use the faint page-wide atmospheric wireframe texture and angled line accents on spacious surfaces. The community photo is a transparent cutout, rendered with a gentle violet shadow and black bottom fade. Preserve realistic faces; never imply the pictured people are identified students.

## Color tokens

| Token | Hex | Usage |
|---|---|---|
| background | #090A0E | Page canvas |
| surface | #11141B | Panels / cards |
| surface-raised | #191D26 | Raised controls |
| stroke | #303742 | Subtle outlines, dividers |
| text | #F3F6F3 | Primary reading and display |
| muted | #A5AFB9 | Body, secondary actions |
| teal | #77E9CE | Primary accent, focus, ready |
| ice | #C8E8F8 | Gradient mid-stop |
| violet | #BC91FC | Secondary accent |
| pink | #EC8DDA | Tertiary accent |
| warning | #F9D48C | Attention (future semantic) |
| danger | #FF9D9D | Error (future semantic) |

Primary gradient: `linear-gradient(105deg, #77E9CE 0%, #C8E8F8 43%, #BC91FC 100%)`. Primary button uses #080B10 dark lettering, not white. Keep text labels alongside semantic colors. Do not use gradients for long body copy.

## Type

| Style | Family / weight | Desktop size / line height | Usage |
|---|---|---|---|
| Hero | Barlow Condensed Bold / 700 | 120 / 100 px, -1.8% | 3-line headline; mobile 74 / 63 px at 390 |
| Section H2 | Barlow Condensed Bold / 700 | 64 / 57 px, -1.2% | Section titles; mobile 48 / 45 |
| Final CTA H2 | Barlow Condensed Bold / 700 | 58 / 52 px | Mobile 49 / 46 |
| Brand | Barlow Condensed Bold / 700 | 32 / 32 px, -3.5% | Wordmark |
| Card title | Space Grotesk Bold / 700 | 23 / 29 px | Sentence case |
| Body | Space Grotesk Regular / 400 | 18 / 28–30 px | Landing introduction; mobile 16 / 25 |
| Hero body | Space Grotesk Regular / 400 | 19 / 28.5 px | Hero description |
| Card body | Space Grotesk Regular / 400 | 15 / 22.5 px | Supporting copy |
| Button | Space Grotesk Bold / 700 | 15 / 23 px | Primary; secondary 13; mobile primary 13 |
| Navigation | Space Grotesk Regular / 400 | 14 / 22 px | Text links |
| Technical label | DM Mono Regular / 400 | 12 / 18 px, +10% tracking | Eyebrows, section labels |
| Caption | DM Mono Regular / 400 | 11 / 17 px, +8–10% | Image caption and scroll label |

All three fonts are locally bundled under SIL Open Font License. Use the exact included fonts for consistent renders and Figma import.

## Layout

- Desktop artboard 1440 px; 1280 px content max-width, 80 px outer margins, suggested 12-column reference grid with 24 px gutters.
- Tablet at 1150 px and below: 40 px gutters/margins. At 760 px and below: single-column flow and compact navigation.
- Mobile artboard 390 px: 20 px margins, 16 px suggested inner gutters, 12 px actual card spacing. At 380 px and below: 16 px outer margins.
- Scale: 4, 8, 12, 16, 24, 32, 48, 64, 96px. Allow exceptions for precise visual fit.
- Hero desktop: 1280 × 650 px; radius 10 px; photo on right, text left. Mobile: a stacked photo below text.
- Value cards: desktop 3 columns, 18 px gap; mobile 1 column, 12 px gap. Card radius 12px, muted border, 56×2px accent strip.
- Header: 96 px desktop, 76 px mobile; CTA remains accessible in small view.
- Footer: restrained brand, context, return-to-top navigation.

## Components & interaction

**Primary CTA** — pill / 999px radius, 52px desktop height, 46px mobile; 23px desktop horizontal padding, gradient fill, dark bold text. Hover: subtle upward translation and glow. Active: initial vertical position. Disabled: 40% opacity, noninteractive.

**Secondary CTA** — 44px desktop, 39px mobile in header; 1px #525969 border and dark translucent surface, light label. Hover: mint outline and mint text.

**Text link** — muted body color; hover mint. Arrow direction reinforces destination. Section links navigate smoothly, except with reduced-motion setting.

**Focus** — 2px mint outline with 5px offset for interactive controls. Visible keyboard focus is mandatory. Do not rely on color alone. Keyboard-accessible native dialog and mobile menu.

**Value card** — 1px #303742 stroke, radius 12px, dark gradient surface; 51px icon container with 10px radius and accent-tinted outline. 26px desktop padding, 21px mobile. Three variants: mint, violet, pink.

**Brand** — three descending slanted bars; condensed wordmark plus mint dot. This is a draft brand identity for the Lab, not the reboot01 official logo.

**Section marker** — 10×23px slanted gradient slash + DM Mono uppercase label.

## Background and imagery

- Near-black #0B0B0C texture with faint teal wire meshes at the upper and lower left and a subtle purple bloom at the right, with no sparks.
- One full-page decorative layer, kept behind all content and ignored by assistive technology.
- The texture drifts slowly over a 96-second loop using CSS transforms. The photograph, type and controls do not move. Reduced-motion preference disables movement.
- Use the same original type, components and semantic tokens. The background is not a new component redesign.
- Keep the existing group photo and soft fade for readable copy and smooth integration.

## Reusability

The CSS tokens, style specification and component examples establish a candidate design language. Once approved, use these assets to create your personal future design skill. No new skill has been installed.

## Implementation

The background settings are now supplied by the Go API and persisted in SQLite. Earlier Figma imports and screenshots represent v0.1 and are historical references only.

## Illustrated sections

The landing page uses `frontend/src/LabStory.jsx` and `frontend/src/story.css` for The Idea and What’s Next.

- Pair a full-height mint-to-lilac slash with a short, stacked Anton heading. Keep the explanation in Space Grotesk and leave the background visible between elements.
- Give each idea a scene from student life. The mint horizon represents progress, the violet terminal represents practice, and the pink pixel characters represent peer learning. Draw new scenes in a 400 × 300 SVG viewBox. Keep important details clear of the clipped lower-left corner.
- Repeat the angled frame, thin scanlines, small stars and DM Mono edition number. Set the caption below the artwork. Stagger the prints vertically on wide screens and alternate their alignment on phones. Keep the reading order stable.
- Reserve the tilted iridescent pass for student access. Show availability directly on the pass. Its decorative barcode carries no student data. Keep the status readable without hovering and open the access dialog with a native button.
- Motion is optional. The global reduced-motion rules disable the artwork zoom and ticket tilt transition.

## My Space

Use the same wireframe background, frosted header and Anton lettering as the landing page. Profile panels borrow the festival lineup layout. Each panel pairs a slanted iridescent rule with a short heading, an oversized vertical word behind the artwork and a colored caption tab. Mint identifies the portrait, violet the code stack, and pink the audit graphic. Keep the face circular and in color. Place the gender mark on the lower right rim only when available. Preserve the order of the three panels when stacking them on phones.
