# Design doc

Write `./documents/features/{YYYY-MM-DD}_{slug}.md` in the shape of `design-doc-example.md`: Goal,
Requirements, Design, and Rollout when there is a migration. No other sections. One page.

First read the code the change touches and the feature docs around it. Take facts from old docs, never
their shape.

- **Requirements**: one behavior each, in the user's words. Tell the user which ones you inferred.
- **Design**: the mechanism, so someone who read only this could build it. Where the data is stored or
  computed from, how it loads, how it updates live, where each rule is enforced, which class owns it.
- **Every decision shows the real thing**: SQL, a type, a class, a route, a flow. A changed screen is one
  line.
- **Say each fact once.** Cut any sentence whose loss would not change what gets built.
- **Design changed later** → edit the doc in place, so it always describes what was built.
