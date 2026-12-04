# Fitness Atelier editorial asset library

Use the semantic category map in `manifest.json`. Resolve each path relative to this directory; at app root use `visuals/` before the path. Bind width/height and object-position from the manifest, use standard srcset candidates 480w and 960w, and lazy-load assets below the fold. Prefer explicit CSS aspect ratio to avoid layout shifts. Use the manifest's blank alt with adjacent titles (decorative use); its descriptive alt is provided only for an informative placement without an equivalent caption.

If there is no matching category, use fitness-recovery. If an image fails, use its warm beige fallback without removing any title, label or control. Never reuse these photos for form or instruction; use separately reviewed instructional assets instead.

Original generated editorial still lifes with no supplied reference assets and no external library dependency. App installation/use requires no external image service. Output rights are subject to applicable OpenAI terms. These photos make no exclusivity or clearance claim. Do not change the meaning of an existing asset ID when replacing the source; increment the version.

The Atelier landing uses `fitness-atelier-portrait`, a separate 2:3 hero with an editorial arch-safe crop. Weekly Workout uses the 3:2 still lifes. The portrait is fictional and not an instructional photograph.

The Home image is carried forward from ELU-11. DES-009 uses unmodified Google Fonts web distributions of Lora v37 (400–500) and DM Sans v17 (400–600). Upright Latin and Latin Extended WOFF2 assets are served locally, with the respective SIL Open Font License 1.1 notices in `fonts/`. No italic assets or external font requests are used. Use `import.meta.env.BASE_URL` for public asset URLs in React.

- `images/food-planned.webp`: original AI-generated editorial dal-and-rice still life commissioned for Eluniva, optimized to a 320px static WebP. Decorative meal inspiration only; not a record of consumption, portion size or nutrition. No third-party photo or remote request.
- `images/food-my-menu-480.webp` and `images/food-my-menu-960.webp`: wide decorative adaptation of the original dal-and-rice still life for the My menu hero. The diary keeps its original square image. No consumption, portion, or nutrient information; no external image request.
- `images/recipe-*-480.webp` and `images/recipe-*-960.webp`: original matched photos for four bundled sample recipes only, loaded in recipe detail on demand. Unknown, changed or personal recipes never use a generic substitute. These assets are decorative and do not document consumption or a prescribed serving.
