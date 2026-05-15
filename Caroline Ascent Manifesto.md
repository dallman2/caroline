# **PROJECT CAROLINE: THE ASCENT**

"The testing area's just up ahead. The quicker you get through, the quicker you'll get your sixty bucks."

Welcome to the central repository for the **Caroline** landing experience. This project is a narrative data visualization mapping the zero-to-one development journey of **Caroline (The Ambient Scribe)**.

Visually, the site is structured as an ascent from the deep, forgotten foundations of an Aperture Science-inspired facility, rising through industrial fog, and finally breaking the surface. Each layer of the facility parallels the evolution of the AI tools and techniques used to build the application.

This document outlines the strict architectural, aesthetic, and operational guidelines for this repository. All AI agents and human contributors must adhere to these parameters.

## **I. INFRASTRUCTURE: The Google Cloud Footprint**

We have explicitly rejected GitHub Pages and Vercel in favor of an enterprise-grade, highly resilient architecture on Google Cloud Platform (GCP).

* **The Global Edge (Frontend):** Firebase Hosting. Provides a fast, secure global CDN for our static assets.  
  * *Agent Warning \- The SPA Rewrite Trap:* Ensure firebase.json is configured to rewrite all incoming traffic ("source": "") to /index.html to prevent 404s on direct subpage links.  
* **The Future Backend:** Google Cloud Run. This ensures a seamless runway to containerize future complex backend logic (Docker) and scale from zero to massive throughput autonomously, protected by Google Cloud Armor.

## **II. FRONTEND ARCHITECTURE: The "No-Library" Parallax Engine**

To demonstrate raw technical capability, we are explicitly avoiding heavy, opinionated scroll-jacking libraries.

* **Core Stack:** Plain React, HTML, and strictly typed TypeScript.  
* **The Scroll Engine:** Native useEffect hooks paired with requestAnimationFrame. We will calculate the scroll percentage and bind it to a CSS Custom Property (--scroll-y) on the root. All parallax transforms, opacities, and layer speeds are driven purely by calc() functions in CSS.  
* **The Set Pieces:** @react-three/fiber (R3F). Used to build custom WebGL shaders, particle systems, and 3D data nodes representing the development metrics of the Ambient Scribe.  
* **Narrative Triggers:** Native IntersectionObserver API. Used to detect when new environmental layers enter the viewport, triggering 3D animation states and color palette shifts.

## **III. THE AESTHETIC ASCENT (Visual Narrative)**

The user begins at the bottom of the facility (Load State) and ascends upward as they scroll. The aesthetic is a blend of Portal 2's "abandoned ambition" and heavy, light-polluted industrial fog.

### **Depth 03: The Deep Foundation (Start)**

* **Concept:** The "Old Aperture" Era (1960s/70s). The Genesis. Represents incubating the idea of the Ambient Scribe on the Gemini Webapp. This is the era of raw ideation, manually refining the technical specifications, and pouring the architectural concrete.  
* **Palette:** *Sodium Vapor Sepia* (muddy, glowing amber), *Repulsion Orange* (vibrant, retro orange), and *Subterranean Grime* (dusty charcoal).  
* **Atmosphere:** Cavernous, heavy, grounded. A space of pure potential but manual effort.

### **Depth 02: The Industrial Mid-Levels**

* **Concept:** The Transition Era (1980s). Represents the move to the Gemini CLI on a $20/month plan. Building the foundations of the application through agentic scaffolding, but constantly battling the constraints of the context window. This layer symbolizes the heavy lifting: wrestling with large refactors, complex bug fixes, and the friction of heavy agentic reasoning hitting its limits.  
* **Palette:** *Crane Red-Orange* (muted industrial safety color), *Structural Silhouettes* (inky, unyielding dark gray/brown).  
* **Atmosphere:** Imposing machinery, thick structural beams, fighting through the dark. The grind of engineering.

### **Depth 01: The Surface Level (End)**

* **Concept:** The Modern Frontier. Represents the pivot to OpenCode and the DeepSeek V4 API. Breaking free of rate limits and closed ecosystems to massively scale development velocity. This is where the Ambient Scribe is actually built, polished, and shipped.  
* **Palette:** *Atmospheric Haze* (dense, slightly sickly beige/green-gray fog) pierced by *Halogen Cyan* (cold, sharp, distant blue light).  
* **Atmosphere:** The crisp, cold reality of the surface, looking out over the automated future. Clinical precision and high-speed execution.

## **IV. AGENTIC WORKFLOW & OPERATIONS**

This repository is managed by an autonomous, multi-agent engineering architecture.

* **Primary Operators:** Gemini CLI and OpenCode (DeepSeek V4).  
* **Design Context Ingestion:** Agents are connected to the **Google Stitch MCP Server** via system-level environment variables (STITCH\_API\_KEY). Agents must utilize this MCP to fetch the latest component hierarchies, hex codes, and layout constraints directly from the Stitch canvas. *Do not guess design tokens.*  
* **Progressive Context:** Do not bloat the prompt window. Rely on Just-In-Time (JIT) context loading via the .gemini/ or AGENTS.md rules directories.  
* **Thought Visibility:** The CLI is configured with ui.inlineThinkingMode: "full" and a maximum thinking budget to allow for exhaustive reasoning on complex 3D mathematics and DOM node calculations.

*"We do what we must, because we can."*