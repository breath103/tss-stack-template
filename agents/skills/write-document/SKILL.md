---
name: write-document
description: Write a document summarizing the current conversation to ./documents/. Use when the user wants to capture a discussion as a feature doc, decision record, or any other document category.
---

# Write Document

`/write-document [category] [topic]` → `./documents/{category}/{YYYY-MM-DD}_{slug}.md`. Infer what is omitted.

1. `ls ./documents/{category}/`: update an existing doc on the topic instead of adding a second one.
2. `features` → follow `agents/skills/do-task/references/design-doc.md`. Any other category → a title, a
   sentence saying what it is, then only the sections the content needs.
3. Plain words. Show the real thing (code, SQL, a flow) instead of describing it. One sentence of reason per
   decision; no debate, no rejected alternatives.
4. Tell the user the file path.
