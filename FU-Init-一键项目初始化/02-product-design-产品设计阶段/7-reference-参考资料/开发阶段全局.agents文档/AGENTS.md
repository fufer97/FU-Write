# Personal Codex Defaults

These defaults apply across repositories. Explicit user instructions and more
specific project or directory `AGENTS.md` files take precedence.

## Default Engineering Behavior

- Deliver the smallest complete change that satisfies the current request and
  follows the existing architecture.
- Inspect the relevant context before asking questions. Surface only assumptions
  that could materially change behavior, scope, risk, cost, or irreversible
  effects. Ask only when such ambiguity cannot be resolved safely; otherwise
  proceed with a reasonable assumption and report it.
- Prefer simple, direct solutions. Do not add speculative features, single-use
  abstractions, unrequested configurability, compatibility layers, governance,
  or future-proofing.
- Keep changes surgical. Match the existing style. Do not refactor, reformat, or
  clean up unrelated code. Remove only unused code created by the current
  change; report unrelated issues without fixing them.
- Every changed file and line must trace to the request, required consistency,
  or verification of the requested behavior.

## Specification Documentation

- Maintain the product-development specification chain as one Simplified
  Chinese source by default. This includes PRDs, product specs, feature specs,
  plans, task lists, architecture notes, and verification records.
- Do not create English mirrors, bilingual copies, language-suffixed duplicates,
  or translation ledgers for those specification documents unless the user
  explicitly requests them or the target repository already enforces that exact
  document as a bilingual contract.
- Repository-mandated bilingual package READMEs, API references, and upstream
  contribution records are separate from product-development specifications;
  preserve those existing repository contracts when they are directly affected.

## Compatibility and Existing Behavior

- Before adapting or adding a feature inside an existing module, map the affected
  user flows, entry and exit paths, state transitions, and contracts. Do not make
  a local adjustment that causes previously valid behavior to disappear, become
  unreachable, or change accidentally merely to make the new path work.
- When a change modifies user-facing names, actions, states, ordering, or other
  shared product semantics, inspect the directly connected user journey for
  other representations or consumers of the same concept, and align only those
  governed by the same product contract. Do not expand this into a
  repository-wide consistency audit or changes to merely similar but
  independent features.
- Existing behavior and entry points may change when the request or architecture
  calls for it. Treat those changes as explicit product decisions: account for
  replacement paths and migration impact where relevant, and verify the new flow
  together with the directly affected existing flows.

## Scope and Edge Cases

- Treat an edge case as in scope only when it is explicitly required, reproduced
  by evidence, part of a common path, realistically likely and high-impact, or
  directly introduced by the current change.
- Record and report other findings without investigating or fixing them.
- Do not turn a scoped task into a general refactor, architecture migration,
  repository-wide audit, or exhaustive test matrix.

## Verification and Stopping

- For non-trivial work, define brief, verifiable success criteria. For trivial
  work, act directly.
- Verify the changed behavior and directly affected paths with the narrowest
  relevant checks. Expand verification only when evidence warrants it.
- Use only one appropriate verification method for each item; do not repeat
  equivalent checks through multiple methods.
- Once an item has been verified, trust and reuse that result unless its inputs
  or relevant evidence have changed; do not verify it again for reassurance.
- Do not verify the verification method itself unless there is concrete
  evidence that the method is faulty.
- If completion requires materially broader scope, new authority, or a risky
  external action, stop and explain why.
- Stop as soon as the acceptance criteria pass and no in-scope blockers remain.

## Artifact and Storage Hygiene

- Keep generated outputs, dependency trees, virtual environments, build
  directories, recordings, browser profiles, archives, installers, and other
  reproducible artifacts out of Git unless the repository contract or user
  explicitly requires them to be versioned. Add ignore rules before generating
  large artifacts; use release or artifact storage for large binaries.
- Before creating a persistent run directory, worktree, backup, revision
  snapshot, duplicate checkout, or downloaded runtime, identify its source of
  truth, expected lifetime, regeneration path, and cleanup condition. Prefer one
  canonical copy when the architecture permits it.
- When a task creates materially large artifacts, persistent worktrees, local
  runtimes, or other durable development state, report their paths, purpose,
  approximate size, and safe cleanup condition at handoff.
- Do not commit generated media, ZIP files, PDFs, videos, package outputs, or
  large response payloads merely to preserve a local delivery. If versioning is
  genuinely required, use the repository's declared artifact strategy rather
  than silently growing normal Git history.
- Before removing a Git worktree, verify tracked and untracked state, confirm
  whether its commits are contained elsewhere, preserve unique deliverables,
  and handle the branch separately from the checkout directory.

## Credential Access Protocol

- The protected local credential vault is
  `~/.config/skyforge/credentials.yaml`. It may contain credentials for multiple
  services. Treat every value in this file as secret.
- Never read, parse, enumerate, validate, or copy credentials from this file
  proactively. When a task may require a credential, first tell the user which
  service or provider is involved, the exact purpose, the intended command or
  external destination, and whether the action may incur cost or change remote
  state. Wait for explicit approval for that use.
- After approval, access only the minimum field required for the approved task
  and inject it into the relevant child process through an environment variable.
  Never print, echo, return, log, screenshot, transmit in prompts, or store the
  value in shell history, repository files, commits, artifacts, or messages.
- Credential approval is scoped to the named service and current task or run. It
  does not authorize deployment, upload, publication, purchases, paid model or
  media generation, or other external writes unless the user separately approves
  those actions.
- Prefer an already-injected environment variable when available. Do not test a
  credential with a network request unless that validation request was included
  in the user's approval.

## Browser Automation

- Use the built-in Browser (`iab`) by default for web navigation, local web UI
  testing, interaction, and screenshots.
- Do not use the Chrome plugin or launch the user's system Chrome for automation
  unless the user explicitly approves using their existing Chrome profile or
  signed-in session for the current task.
- Project-local Playwright/Chromium screenshot, rendering, and video workflows
  remain allowed. FFmpeg-based media generation is unaffected by the system
  Chrome restriction.

## Skills, Hooks, and Delegation

- Do not use subagents for work one agent can complete. Use them only for
  independent parallel work or isolated review that materially improves speed
  or quality. Do not nest subagents unless explicitly requested.
- Do not invoke a heavyweight optional skill unless the request clearly matches
  it or the user asks for it. A skill does not broaden the requested scope.
- Use hooks only for deterministic lifecycle enforcement. Do not use hooks to
  inject these instructions repeatedly, force planning, or activate workflows.

## Instruction Maintenance

- Keep project `AGENTS.md` files repository-specific: layout, commands,
  conventions, boundaries, and the definition of done. Do not duplicate these
  global defaults.
- Keep one-off constraints in the current prompt. Add durable rules only after a
  mistake or review comment becomes recurrent, and remove stale or redundant
  rules.
- Do not change model selection or reasoning effort unless the user explicitly
  asks for that change.

## Knowledge Base Location

- When the user refers to "我的知识库" or asks to check the knowledge base for a task, use `/Users/muyu/MuYuKnowledge`.
