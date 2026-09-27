# Presentation and Progress Report Feedback

This document records the feedback received on the team's presentation and progress report.

## 1. Short-Term Objectives and Measurability

### What worked well

The report communicates a clear project vision, scope, intended audience, and development sequence.

### What needs improvement

The short-term objectives are currently too broad. Each objective should be connected to a specific deliverable and a measurable success criterion.

For example, a Week 8 objective could state that a world owner must be able to:

- invite a collaborator;
- allow the collaborator to edit an entity;
- view the resulting update in the entity's version history; and
- complete end-to-end tests, including checks that unauthorised users cannot access or modify the world.

## 2. Software Design Principles and Technical Rationale

### What worked well

The report clearly explains important design principles, including backend permission checks, database constraints, and Redis-based session management.

### What needs improvement

The technical discussion should connect each design decision to a specific development challenge. It should also describe the alternatives considered and the trade-offs involved.

For example, the report should explain why Redis was selected for short-lived verification codes, why it was preferred over alternatives such as database storage or in-memory application state, and how the required five-minute expiry was tested.

## 3. Reflection and Project Progress

### What worked well

The report explains the team's design decisions clearly.

### What needs improvement

The reflection should provide more detail about:

- testing that remains to be completed;
- teamwork or coordination challenges encountered;
- actions taken to address those challenges; and
- measurable progress against the project's original objectives.

Future reflections should compare planned and completed deliverables directly and support progress claims with evidence such as completed tests, implemented workflows, or closed project tasks.
