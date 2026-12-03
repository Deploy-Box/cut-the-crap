---
name: create-recipe
description: "Create a practical recipe from a user's ingredients, preferences, or meal idea, or save a recipe when an authorized Cut The Crap action is available."
---

# Create or save a recipe

## Create a recipe

- Generate a practical recipe from the user's request. If the Cut The Crap recipe-generation action is unavailable, create it directly.
- Follow the user's ingredients, servings, equipment, dietary needs, and time constraints. Ask a focused question only when a missing detail materially changes the recipe.
- Provide realistic quantities, concise steps, and useful prep/cook/total times when they can be estimated. Mark estimates as approximate; do not present them as source facts.
- Do not imply that a generated recipe came from a website. Do not invent a source URL.
- Keep the response focused on the recipe: title, servings, times, ingredients, instructions, and only useful notes.

## Save a recipe

- Save only when the user explicitly asks to save it and an authorized Cut The Crap save action is available.
- Send only the recipe fields requested by that action. Include the source URL for an extracted recipe when available; generated recipes have no source URL unless the user supplied one.
- Never claim a recipe was saved unless the save action reports success. If saving is unavailable, say so plainly and provide the recipe in chat.
- If the action reports a duplicate, a save limit, or an error, report that result accurately. Do not retry a write unless the user asks and the action's guidance permits it.
