# 1. Cards are data, interpreted by the engine

**Status:** accepted, 2026-12-22

## Context

Slide types were functions in code. A new one needed a programmer, and an AI could not add one safely. Templates of fixed slides, on the other hand, break when there are five items instead of three.

## Decision

A card is a declarative file: what it receives, how its parts relate, how it may look. One interpreter draws all of them and knows none. What needs real calculation, such as placing a tree, is a block of the engine that a card picks and configures.

## Consequences

- Any AI can write a card, and running it is safe, because it carries no code.
- One card covers any number of items in its range.
- A layout the nodes cannot express needs a new node or block, in code and with review.
- The format is a contract: `format: 1` can only grow.
