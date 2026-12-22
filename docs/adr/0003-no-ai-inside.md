# 3. The engine does not call an AI

**Status:** accepted, 2026-12-22

## Context

The same product has to work as an app that calls an API and, later, inside the assistant people already use.

## Decision

The engine receives data and answers with files or with problems. Whoever calls it brings the AI. The deck schema and the description of the cards are generated from the cards, ready to be given to a model.

## Consequences

- An app, an MCP server and a plugin share the engine unchanged.
- The same input always gives the same presentation, which makes it testable.
- Messages must be good enough for a model to fix the data without help.
