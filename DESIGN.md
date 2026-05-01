---
tokens:
  palette:
    primary:
      light: "#aa3bff"
      dark: "#c084fc"
      description: "Electric Purple - the brand's core accent used for focus states, primary actions, and identity."
    surface:
      base:
        light: "#ffffff"
        dark: "#16171d"
      inset:
        light: "#f4f3ec"
        dark: "#1f2028"
      overlay:
        light: "rgba(255, 255, 255, 0.8)"
        dark: "rgba(22, 23, 29, 0.8)"
    text:
      headline:
        light: "#08060d"
        dark: "#f3f4f6"
      body:
        light: "#6b6375"
        dark: "#9ca3af"
    border:
      light: "#e5e4e7"
      dark: "#2e303a"
    status:
      danger: "#ff4444"
      success: "#44ff44"
      info: "#2196F3"
    aperture:
      white: "#E5E7E9" # Clinical, sterile light gray
      green: "#5C6B4A" # Muted overgrowth olive
      rust: "#A85A32"  # Oxidized industrial decay
      cyan: "#00AEEF"  # Active tech / Portal blue
      orange: "#F37021" # Vintage / Propulsion orange
      grime: "#2B2D2F" # Deep subterranean charcoal
  
  typography:
    family:
      sans: "system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
      mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    size:
      h1: "56px"
      h2: "24px"
      body: "18px"
      caption: "12px"
    line-height:
      body: "1.45"
      headline: "1.18"

  spacing:
    unit: "8px"
    container: "1126px"

  shadows:
    default: "rgba(0, 0, 0, 0.1) 0 10px 15px -3px, rgba(0, 0, 0, 0.05) 0 4px 6px -2px"
    dark: "rgba(0, 0, 0, 0.4) 0 10px 15px -3px, rgba(0, 0, 0, 0.25) 0 4px 6px -2px"

  radii:
    small: "4px"
    medium: "6px"
    large: "8px"
    full: "9999px"

---

# Caroline Design System

Caroline is a collaborative workspace that blends infinite-canvas whiteboarding with real-time audio intelligence. The design system reflects a "Technical Humanism" — it is precise and performant, yet warm and approachable, set against a backdrop of industrial evolution and reclaimed space.

## Design Intent

### Technical Humanism & The Laboratory
The interface communicates reliability through a rigorous underlying grid. It draws heavy inspiration from high-stakes testing environments—specifically the clinical, unfeeling perfection of a laboratory set against the inevitable decay of time.
- **Sterile Perfection**: Using **Aperture White**, we create spaces that feel clinical and intentional.
- **Vibrant Decay**: The presence of **Overgrowth Green** and **Industrial Rust** reminds the user that this is a living system, where nature and entropy are aggressively reclaiming human achievement.

### Spatial Layering & The Void
Caroline uses depth to organize information, suggesting a facility built into a cavernous, subterranean world.
- **The Base**: The canvas or main background, often utilizing **Subterranean Grime** for depth in dark mode.
- **The Inset**: Used for code blocks or secondary metadata, suggesting a "drilled-down" level of detail within the facility's walls.
- **The Active Tech**: **Electric Cyan** and **Repulsion Orange** are used sparingly to represent active technology, "hardlight" bridges of information, and the vintage, bold energy of the system's foundational era.

### Approachable Precision
Visual cues like the "tick marks" at section boundaries and the use of monospace for counters and IDs suggest a tool built with engineering precision. Generous whitespace and a focus on legibility ensure that the tool remains accessible to non-technical collaborators.

## Visual Language

### Color & Contrast: The Testing Track
The system supports both Light and Dark modes, leveraging the Aperture palette to shift the mood:
- **Light Mode**: Focuses on the **Aperture White** and **Electric Cyan**, emphasizing the sterile "Testing Track" aesthetic.
- **Dark Mode**: Leans into **Subterranean Grime** and **Industrial Rust**, highlighting the facility's hidden, cavernous nature.

### Layout & Spacing
The layout follows a strict 8px grid. Components are built to be responsive, with specific font size and spacing adjustments for smaller screens to ensure the "creative first" posture is maintained across devices.

### Motion & Feedback: Kinetic Energy
Transitions are snappy (typically 0.1s to 0.3s). Interactive elements use the "Portal" colors (**Cyan** and **Orange**) to provide unambiguous state feedback, mirroring the kinetic energy of propulsion and repulsion.
