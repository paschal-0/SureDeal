# Design System Specification: High-Confidence Editorial Fintech

## 1. Overview & Creative North Star
**Creative North Star: "The Ethereal Vault"**
This design system moves beyond the cold, rigid structures of traditional banking to create a "Digital Sanctuary." We reject the "template" aesthetic in favor of an editorial-led experience that feels curated, premium, and calm. 

The system achieves authority through **intentional asymmetry** and **tonal layering**. Instead of boxing data into grids, we allow information to breathe, using wide margins and high-contrast typography scales. We treat the UI not as a flat screen, but as a series of translucent, physical layers—mimicking high-end stationery and frosted architectural glass.

---

## 2. Colors & Surface Philosophy
The palette is rooted in a "Canvas" base, providing a softer, more organic foundation than pure digital white.

### The "No-Line" Rule
**Explicit Instruction:** 1px solid borders are strictly prohibited for sectioning or containment. Boundaries must be defined solely through:
1.  **Background Color Shifts:** Placing a `surface-container-low` component against a `surface` background.
2.  **Negative Space:** Using the spacing scale to create mental groupings.
3.  **Tonal Transitions:** Moving from a light foundation to a subtle mesh-textured area.

### Surface Hierarchy & Nesting
Treat the UI as a stack of fine paper. Depth is achieved by "nesting" tokens:
*   **Foundation:** `background` (#F8FAF3)
*   **Sectioning:** `surface-container-low` (#F2F4ED)
*   **Interaction Layer:** `surface-container-lowest` (#FFFFFF) for cards and inputs.
*   **Elevated Accents:** `primary-container` (#C8F542) for high-priority calls to action.

### The "Glass & Gradient" Rule
To inject "soul" into the interface, use 135° soft gradients (Lemon to Mint) for hero moments. For floating overlays or navigation bars, use **Glassmorphism**:
*   **Token:** `surface-container-lowest` at 70% opacity.
*   **Effect:** 20px - 40px Backdrop Blur. 
*   **Result:** The background pattern/color bleeds through, softening the UI’s edges and making it feel integrated rather than "pasted on."

---

## 3. Typography
We utilize a triple-font strategy to balance character, readability, and technical precision.

*   **Display & Headlines (Sora):** Used for large, authoritative statements. Sora’s geometric yet friendly curves provide the "Trust" factor. Use wide letter-spacing (-0.02em) for a high-end editorial feel.
*   **Body & UI (Manrope):** The workhorse. Manrope offers exceptional legibility at small sizes. Ensure a generous line-height (1.6) to maintain the "Calm" personality.
*   **Financial Data (JetBrains Mono):** **Non-negotiable for values.** This monospace font ensures that numbers align perfectly in tables and dashboards, conveying "Finance-Grade" precision.

---

## 4. Elevation & Depth
We eschew traditional "drop shadows" in favor of **Tonal Layering** and **Ambient Light.**

### The Layering Principle
Depth is achieved by "stacking." A `surface-container-lowest` card placed on a `surface-container-low` background creates a natural, soft lift.

### Ambient Shadows
When a component must float (e.g., a modal or floating action button):
*   **Blur:** 40px to 60px.
*   **Opacity:** 4% – 8%.
*   **Color:** Use a tinted version of `on-surface` (#191C18) rather than pure black to mimic natural light.

### The "Ghost Border" Fallback
If accessibility requires a container edge, use a **Ghost Border**:
*   **Token:** `outline-variant` (#C4C9AF).
*   **Opacity:** Max 20%.
*   **Stroke:** 1.75px (matching icon weight).

---

## 5. Components

### Buttons & Inputs
*   **Primary:** `primary-container` background with `on-primary-container` text. 
*   **Shape:** 999px (pill-shaped) for actions; 14px-20px for large inputs to maintain a friendly, modern stance.
*   **Interactions:** On hover, apply a subtle 135° gradient shift (Lemon to Mint).

### Cards & Lists
*   **Radius:** 20px to 28px.
*   **Constraint:** Forbid divider lines. Separate list items using 12px - 16px of vertical white space or alternating subtle background shifts between `surface-container-lowest` and `surface-container-low`.
*   **Signature Texture:** Cards may feature a 4% opacity dot pattern in the top-right corner to indicate "premium" craftsmanship.

### Financial Chips
*   **Style:** Low-contrast backgrounds (e.g., `tertiary-container`) with high-contrast text.
*   **Typography:** Always use JetBrains Mono for the currency and value within the chip.

### Signature Component: The "Confidence Indicator"
A custom visualization tool for fintech. Uses a soft Aqua accent (#3ECFA5) mesh gradient within a 28px rounded container to show transaction health or portfolio growth.

---

## 6. Do’s and Don’ts

### Do:
*   **Do** use asymmetrical layouts (e.g., a large display heading aligned left with a body paragraph pushed significantly to the right).
*   **Do** use JetBrains Mono for any string containing a currency symbol or decimal point.
*   **Do** use 1.75px strokes for all iconography to maintain a bespoke, cohesive visual weight.

### Don't:
*   **Don't** use 100% opaque, high-contrast borders. It breaks the "Ethereal Vault" aesthetic.
*   **Don't** use "Standard" blue for links. Use `tertiary` (#006C52) or `secondary` (#006E2D) to stay within the organic palette.
*   **Don't** cram information. If a screen feels busy, increase the spacing tokens and move to a multi-step "Wizard" flow. Trust is built through clarity, not density.